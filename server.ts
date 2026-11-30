import express from "express";
import path from "path";
import fs from "fs";
import os from "os";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import {
  convertEpubForAppleBooks,
  EpubConversionError,
} from "./server/epubAppleConverter";

// We can read the firebase config to avoid hardcoding
import fsSync from "fs";
const firebaseConfigPath = path.join(process.cwd(), "firebase-applet-config.json");
let firebaseConfig: any = {};
if (fsSync.existsSync(firebaseConfigPath)) {
  firebaseConfig = JSON.parse(fsSync.readFileSync(firebaseConfigPath, "utf-8"));
}
const PROJECT_ID = firebaseConfig.projectId;
const DATABASE_ID = firebaseConfig.firestoreDatabaseId || "(default)";

const ADMIN_EMAILS = new Set([
  "kianoshsolheim@gmail.com",
  "kianosh@solheim.online",
]);

function getFirebaseAdminAuth() {
  if (!PROJECT_ID || PROJECT_ID === "remixed-project-id") {
    return null;
  }
  const adminApp = getApps().length
    ? getApp()
    : initializeApp({ projectId: PROJECT_ID });
  return getAuth(adminApp);
}

async function fetchWritingMeta(slug: string) {
  if (!PROJECT_ID) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents:runQuery`;
  const body = {
    structuredQuery: {
      from: [{ collectionId: "blog_posts" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "slug" },
          op: "EQUAL",
          value: { stringValue: slug }
        }
      },
      limit: 1
    }
  };

  try {
    const res = await fetch(url, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" }
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && data[0] && data[0].document) {
      const doc = data[0].document.fields;
      return {
        title: doc.title?.stringValue || "Writings",
        excerpt: doc.excerpt?.stringValue || "",
        imageUrl: doc.imageUrl?.stringValue || ""
      };
    }
  } catch (err) {
    console.error("Error fetching writing meta:", err);
  }
  return null;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  let vite: any;
  if (process.env.NODE_ENV !== "production") {
    vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
  }

  interface EpubConvertJob {
    id: string;
    ownerUid: string;
    workDir: string;
    inputPath: string;
    outputPath: string;
    receivedBytes: number;
    expectedBytes: number;
    outputSize: number;
    status: 'uploading' | 'converting' | 'ready' | 'error';
    progressMessage: string;
    changes: string[];
    transcodedTracks: number;
    error?: string;
    createdAt: number;
  }

  const MAX_EPUB_BYTES = 600 * 1024 * 1024; // 600 MB
  const EPUB_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB (well under Cloud Run's 32 MiB limit)
  const EPUB_JOB_TTL_MS = 30 * 60 * 1000; // 30 min
  const epubConvertJobs = new Map<string, EpubConvertJob>();

  const cleanupEpubJob = async (jobId: string) => {
    const job = epubConvertJobs.get(jobId);
    if (!job) return;
    epubConvertJobs.delete(jobId);
    await fs.promises.rm(job.workDir, { recursive: true, force: true }).catch(() => {});
  };

  const cleanupExpiredEpubJobs = () => {
    const now = Date.now();
    for (const [id, job] of epubConvertJobs.entries()) {
      if (now - job.createdAt > EPUB_JOB_TTL_MS) {
        void cleanupEpubJob(id);
      }
    }
  };

  const verifyAdminCaller = async (
    req: express.Request,
    res: express.Response
  ): Promise<{ uid: string; email: string } | null> => {
    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) {
      res.status(503).json({ error: 'Firebase-autentisering er ikke konfigurert.' });
      return null;
    }

    const authHeader = String(req.headers.authorization || '');
    const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!tokenMatch?.[1]) {
      res.status(401).json({ error: 'Manglende autentisering.' });
      return null;
    }

    try {
      const decoded = await adminAuth.verifyIdToken(tokenMatch[1]);
      const email = (decoded.email || '').toLowerCase();
      if (!email || !ADMIN_EMAILS.has(email)) {
        res.status(403).json({ error: 'Kun admin kan konvertere lydbøker.' });
        return null;
      }
      return { uid: decoded.uid, email };
    } catch {
      res.status(401).json({ error: 'Ugyldig eller utløpt innloggingstoken.' });
      return null;
    }
  };

  // Chunked + async EPUB3 Apple Books converter endpoints (safe for large audiobooks on Cloud Run)
  app.post('/api/epub/convert-apple/init', express.json({ limit: '64kb' }), async (req, res) => {
    const caller = await verifyAdminCaller(req, res);
    if (!caller) return;
    cleanupExpiredEpubJobs();

    const totalBytes = Number(req.body?.totalBytes || 0);
    if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
      return res.status(400).json({ error: 'Ugyldig filstørrelse for EPUB-filen.' });
    }
    if (totalBytes > MAX_EPUB_BYTES) {
      return res.status(413).json({ error: 'EPUB-filen overstiger maksgrensen på 600 MB.' });
    }

    const jobId = crypto.randomUUID();
    const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'epub-job-'));
    const job: EpubConvertJob = {
      id: jobId,
      ownerUid: caller.uid,
      workDir,
      inputPath: path.join(workDir, 'input.epub'),
      outputPath: path.join(workDir, 'output.epub'),
      receivedBytes: 0,
      expectedBytes: totalBytes,
      outputSize: 0,
      status: 'uploading',
      progressMessage: 'Forbereder opplasting...',
      changes: [],
      transcodedTracks: 0,
      createdAt: Date.now(),
    };
    epubConvertJobs.set(jobId, job);

    return res.json({ jobId, chunkSizeBytes: EPUB_CHUNK_BYTES });
  });

  app.post('/api/epub/convert-apple/chunk/:jobId', async (req, res) => {
    const caller = await verifyAdminCaller(req, res);
    if (!caller) return;

    const job = epubConvertJobs.get(req.params.jobId);
    if (!job || job.ownerUid !== caller.uid) {
      return res.status(404).json({ error: 'Konverteringsøkten finnes ikke eller er utløpt.' });
    }
    if (job.status !== 'uploading') {
      return res.status(400).json({ error: 'Konverteringsøkten tar ikke imot flere fildeler.' });
    }

    const MAX_CHUNK_BYTES = 16 * 1024 * 1024;
    try {
      const chunkBytes = await new Promise<number>((resolve, reject) => {
        let received = 0;
        let aborted = false;
        const writeStream = fs.createWriteStream(job.inputPath, { flags: 'a' });

        req.on('data', (chunk: Buffer) => {
          if (aborted) return;
          received += chunk.length;
          if (received > MAX_CHUNK_BYTES || job.receivedBytes + received > MAX_EPUB_BYTES) {
            aborted = true;
            writeStream.destroy();
            reject(new EpubConversionError('Fildelen eller EPUB-filen er for stor.', 413));
            return;
          }
          if (!writeStream.write(chunk)) {
            req.pause();
            writeStream.once('drain', () => req.resume());
          }
        });

        req.on('end', () => {
          if (aborted) return;
          writeStream.end(() => resolve(received));
        });

        req.on('error', (err) => {
          if (aborted) return;
          aborted = true;
          writeStream.destroy();
          reject(err);
        });

        writeStream.on('error', (err) => {
          if (aborted) return;
          aborted = true;
          reject(err);
        });
      });

      job.receivedBytes += chunkBytes;
      return res.json({ receivedBytes: job.receivedBytes });
    } catch (err: any) {
      if (err instanceof EpubConversionError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('Error appending EPUB chunk:', err);
      return res.status(500).json({ error: 'Kunne ikke motta fildel for konvertering.' });
    }
  });

  app.post('/api/epub/convert-apple/start/:jobId', async (req, res) => {
    const caller = await verifyAdminCaller(req, res);
    if (!caller) return;

    const job = epubConvertJobs.get(req.params.jobId);
    if (!job || job.ownerUid !== caller.uid) {
      return res.status(404).json({ error: 'Konverteringsøkten finnes ikke eller er utløpt.' });
    }
    if (job.status !== 'uploading') {
      return res.status(400).json({ error: 'Konverteringen er allerede startet.' });
    }
    if (job.receivedBytes === 0) {
      return res.status(400).json({ error: 'Mottok ingen EPUB-data for konvertering.' });
    }

    job.status = 'converting';
    job.progressMessage = 'Starter konvertering for Apple Books...';

    void (async () => {
      try {
        const result = await convertEpubForAppleBooks(job.inputPath, (msg) => {
          job.progressMessage = msg;
        });
        await fs.promises.writeFile(job.outputPath, result.outputBuffer);
        await fs.promises.unlink(job.inputPath).catch(() => {});
        job.outputSize = result.outputBuffer.length;
        job.changes = result.changes;
        job.transcodedTracks = result.transcodedTracks;
        job.status = 'ready';
        job.progressMessage = 'Ferdig konvertert for Apple Books!';
      } catch (err: any) {
        await fs.promises.unlink(job.inputPath).catch(() => {});
        job.status = 'error';
        job.error = err?.message || 'Kunne ikke konvertere EPUB-filen for Apple Books.';
        if (!(err instanceof EpubConversionError)) {
          console.error('Error in async EPUB conversion job:', err);
        }
      }
    })();

    return res.status(202).json({ status: 'converting' });
  });

  app.get('/api/epub/convert-apple/status/:jobId', async (req, res) => {
    const caller = await verifyAdminCaller(req, res);
    if (!caller) return;

    const job = epubConvertJobs.get(req.params.jobId);
    if (!job || job.ownerUid !== caller.uid) {
      return res.status(404).json({ error: 'Konverteringsøkten finnes ikke eller er utløpt.' });
    }

    return res.json({
      status: job.status,
      progressMessage: job.progressMessage,
      error: job.error,
      outputSize: job.outputSize,
      changes: job.changes,
      transcodedTracks: job.transcodedTracks,
    });
  });

  app.get('/api/epub/convert-apple/download/:jobId', async (req, res) => {
    const caller = await verifyAdminCaller(req, res);
    if (!caller) return;

    const job = epubConvertJobs.get(req.params.jobId);
    if (!job || job.ownerUid !== caller.uid) {
      return res.status(404).json({ error: 'Konverteringsøkten finnes ikke eller er utløpt.' });
    }
    if (job.status !== 'ready') {
      return res.status(409).json({ error: 'Konvertert EPUB er ikke klar ennå.' });
    }

    const offset = Math.max(0, Number(req.query.offset || 0));
    const requestedLen = Number(req.query.length || EPUB_CHUNK_BYTES);
    const length = Math.min(EPUB_CHUNK_BYTES, Math.max(1, requestedLen));

    if (offset >= job.outputSize) {
      return res.status(416).json({ error: 'Ugyldig nedlastingsposisjon.' });
    }

    const actualLen = Math.min(length, job.outputSize - offset);
    let handle: fs.promises.FileHandle | null = null;
    try {
      handle = await fs.promises.open(job.outputPath, 'r');
      const buf = Buffer.allocUnsafe(actualLen);
      const { bytesRead } = await handle.read(buf, 0, actualLen, offset);
      res.status(200);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-Total-Size', String(job.outputSize));
      res.setHeader('Content-Length', String(bytesRead));
      return res.send(buf.subarray(0, bytesRead));
    } catch (err) {
      console.error('Error streaming converted EPUB chunk:', err);
      return res.status(500).json({ error: 'Kunne ikke laste ned konvertert EPUB-del.' });
    } finally {
      await handle?.close().catch(() => {});
    }
  });

  app.delete('/api/epub/convert-apple/:jobId', async (req, res) => {
    const caller = await verifyAdminCaller(req, res);
    if (!caller) return;

    const job = epubConvertJobs.get(req.params.jobId);
    if (job && job.ownerUid === caller.uid) {
      await cleanupEpubJob(req.params.jobId);
    }
    return res.json({ ok: true });
  });

  // Direct single-request endpoint (for small EPUBs < 25 MB)
  app.post('/api/epub/convert-apple', async (req, res) => {
    const caller = await verifyAdminCaller(req, res);
    if (!caller) return;

    const reqWorkDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'epub-upload-'));
    const inputPath = path.join(reqWorkDir, 'input.epub');

    try {
      await new Promise<void>((resolve, reject) => {
        let received = 0;
        let aborted = false;
        const writeStream = fs.createWriteStream(inputPath);

        req.on('data', (chunk: Buffer) => {
          if (aborted) return;
          received += chunk.length;
          if (received > MAX_EPUB_BYTES) {
            aborted = true;
            writeStream.destroy();
            reject(new EpubConversionError('EPUB-filen overstiger maksgrensen på 600 MB.', 413));
            return;
          }
          if (!writeStream.write(chunk)) {
            req.pause();
            writeStream.once('drain', () => req.resume());
          }
        });

        req.on('end', () => {
          if (aborted) return;
          if (received === 0) {
            writeStream.destroy();
            reject(new EpubConversionError('Mottok ingen EPUB-data fra klienten.', 400));
            return;
          }
          writeStream.end(() => resolve());
        });

        req.on('error', (err) => {
          if (aborted) return;
          aborted = true;
          writeStream.destroy();
          reject(err);
        });

        writeStream.on('error', (err) => {
          if (aborted) return;
          aborted = true;
          reject(err);
        });
      });

      const result = await convertEpubForAppleBooks(inputPath);
      const summaryHeader = encodeURIComponent(
        JSON.stringify({
          changes: result.changes,
          transcodedTracks: result.transcodedTracks,
        })
      );

      res.status(200);
      res.setHeader('Content-Type', 'application/epub+zip');
      res.setHeader('X-Apple-Conversion-Summary', summaryHeader);
      res.setHeader('Content-Length', String(result.outputBuffer.length));
      return res.send(result.outputBuffer);
    } catch (err: any) {
      if (err instanceof EpubConversionError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('Error in /api/epub/convert-apple:', err);
      return res.status(500).json({
        error: err?.message || 'Kunne ikke konvertere EPUB-filen for Apple Books.',
      });
    } finally {
      await fs.promises.rm(reqWorkDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // Server-side YouTube search & oEmbed helper to reliably fetch video thumbnails and metadata without API keys or CORS blocks
  app.get('/api/youtube-search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q) {
        return res.json({ items: [] });
      }

      const vimeoMatch = q.match(
        /(?:vimeo\.com\/(?:video\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/)?|player\.vimeo\.com\/video\/)(\d+)(?:\/([a-zA-Z0-9]+))?/i
      );
      if (vimeoMatch?.[1]) {
        const vimeoId = vimeoMatch[1];
        const vimeoHash = vimeoMatch[2] || '';
        const vimeoUrl = vimeoHash
          ? `https://vimeo.com/${vimeoId}/${vimeoHash}`
          : `https://vimeo.com/${vimeoId}`;
        try {
          const oembedRes = await fetch(
            `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(vimeoUrl)}`
          );
          if (oembedRes.ok) {
            const data: any = await oembedRes.json();
            return res.json({
              items: [
                {
                  videoId: vimeoId,
                  title: data.title || '',
                  creator: data.author_name || '',
                  description: data.description || '',
                  link: vimeoUrl,
                  imageUrl: data.thumbnail_url || ''
                }
              ]
            });
          }
        } catch {
          // ignore oembed failure
        }
        return res.json({
          items: [
            {
              videoId: vimeoId,
              title: '',
              creator: '',
              description: '',
              link: vimeoUrl,
              imageUrl: ''
            }
          ]
        });
      }

      const ytIdMatch = q.match(
        /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|v\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
      );
      const directId = ytIdMatch?.[1] || (/^[a-zA-Z0-9_-]{11}$/.test(q) ? q : null);

      if (directId) {
        const watchUrl = `https://www.youtube.com/watch?v=${directId}`;
        try {
          const oembedRes = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`
          );
          if (oembedRes.ok) {
            const data: any = await oembedRes.json();
            return res.json({
              items: [
                {
                  videoId: directId,
                  title: data.title || '',
                  creator: data.author_name || '',
                  description: '',
                  link: watchUrl,
                  imageUrl: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`
                }
              ]
            });
          }
        } catch {
          // fallback if oembed fails
        }
        return res.json({
          items: [
            {
              videoId: directId,
              title: '',
              creator: '',
              description: '',
              link: watchUrl,
              imageUrl: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`
            }
          ]
        });
      }

      // Search YouTube directly and parse ytInitialData
      const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=en`;
      const response = await fetch(searchUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9,nb;q=0.8'
        }
      });

      if (!response.ok) {
        return res.json({ items: [] });
      }

      const html = await response.text();
      const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
      if (!match?.[1]) {
        return res.json({ items: [] });
      }

      const initialData = JSON.parse(match[1]);
      const contents =
        initialData?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
          ?.contents || [];

      const items: Array<{
        videoId: string;
        title: string;
        creator: string;
        description: string;
        link: string;
        imageUrl: string;
      }> = [];

      for (const section of contents) {
        const renderers = section?.itemSectionRenderer?.contents || [];
        for (const entry of renderers) {
          const v = entry?.videoRenderer;
          if (v?.videoId) {
            const vidId = v.videoId;
            const title =
              v.title?.runs?.map((r: any) => r.text).join('') ||
              v.title?.simpleText ||
              '';
            const creator =
              v.ownerText?.runs?.[0]?.text ||
              v.longBylineText?.runs?.[0]?.text ||
              v.shortBylineText?.runs?.[0]?.text ||
              '';
            const desc =
              v.detailedMetadataSnippets?.[0]?.snippetText?.runs
                ?.map((r: any) => r.text)
                .join('') ||
              v.descriptionSnippet?.runs?.map((r: any) => r.text).join('') ||
              '';
            items.push({
              videoId: vidId,
              title,
              creator,
              description: desc,
              link: `https://www.youtube.com/watch?v=${vidId}`,
              imageUrl: `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`
            });
            if (items.length >= 6) break;
          }
        }
        if (items.length >= 6) break;
      }

      return res.json({ items });
    } catch (err) {
      console.error('Error in /api/youtube-search:', err);
      return res.json({ items: [] });
    }
  });

  // Intercept writing pages to inject Open Graph meta tags for link previews
  app.get('/writings/:slug', async (req, res, next) => {
    try {
      const slug = req.params.slug;
      
      // If it ends with /print, ignore the interceptor to let standard logic handle it
      if (slug.endsWith('print')) {
        return next();
      }

      const meta = await fetchWritingMeta(slug);
      let template: string;

      if (process.env.NODE_ENV !== "production") {
        template = fs.readFileSync(path.resolve(process.cwd(), "index.html"), "utf-8");
        template = await vite.transformIndexHtml(req.originalUrl, template);
      } else {
        template = fs.readFileSync(path.resolve(process.cwd(), "dist", "index.html"), "utf-8");
      }

      if (meta) {
        const ogTags = `
          <title>${meta.title} - Kianosh F. Solheim</title>
          <meta name="description" content="${meta.excerpt}" />
          <meta property="og:title" content="${meta.title}" />
          <meta property="og:description" content="${meta.excerpt}" />
          <meta property="og:type" content="article" />
          ${meta.imageUrl ? `<meta property="og:image" content="${meta.imageUrl}" />` : ''}
          <meta name="twitter:card" content="${meta.imageUrl ? 'summary_large_image' : 'summary'}" />
          <meta name="twitter:title" content="${meta.title}" />
          <meta name="twitter:description" content="${meta.excerpt}" />
          ${meta.imageUrl ? `<meta name="twitter:image" content="${meta.imageUrl}" />` : ''}
        `;
        // Replace </head> with ogTags + </head>
        template = template.replace('</head>', `${ogTags}</head>`);
      }

      res.status(200).set({ "Content-Type": "text/html" }).end(template);
    } catch (e: any) {
      if (process.env.NODE_ENV !== "production") {
        vite.ssrFixStacktrace(e);
      }
      next(e);
    }
  });

  // Default handlers
  if (process.env.NODE_ENV !== "production") {
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath, { index: false })); // index: false to avoid intercepting root index.html if we want to add more meta later
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
