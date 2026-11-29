import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import JSZip from 'jszip';
import {
  DOMParser,
  XMLSerializer,
  type Document as XmlDocument,
  type Element as XmlElement,
} from '@xmldom/xmldom';

const execFileAsync = promisify(execFile);

export class EpubConversionError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface AppleConversionResult {
  outputBuffer: Buffer;
  changes: string[];
  transcodedTracks: number;
}

function findElementsByLocalName(
  root: XmlDocument | XmlElement,
  localName: string
): XmlElement[] {
  const all = root.getElementsByTagName('*');
  const out: XmlElement[] = [];
  for (let i = 0; i < all.length; i++) {
    const el = all.item(i);
    if (!el) continue;
    const name = el.localName || el.nodeName.split(':').pop() || '';
    if (name === localName) {
      out.push(el);
    }
  }
  return out;
}

function resolveRelativePath(baseDir: string, relativeHref: string): string {
  let cleanHref = relativeHref.split('#')[0].split('?')[0].replace(/\\/g, '/');
  try {
    cleanHref = decodeURIComponent(cleanHref);
  } catch {
    // keep original
  }
  const combined = baseDir ? `${baseDir}/${cleanHref}` : cleanHref;
  const parts: string[] = [];
  for (const part of combined.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join('/');
}

function makeRelativePath(fromDir: string, targetFullPath: string): string {
  const fromParts = fromDir ? fromDir.split('/').filter(Boolean) : [];
  const toParts = targetFullPath.split('/').filter(Boolean);
  let common = 0;
  while (
    common < fromParts.length &&
    common < toParts.length &&
    fromParts[common] === toParts[common]
  ) {
    common++;
  }
  const ups = Array(fromParts.length - common).fill('..');
  const encodedRest = toParts.slice(common).map((seg) => encodeURIComponent(seg));
  return [...ups, ...encodedRest].join('/');
}

function findZipEntryKeyCaseAware(zip: JSZip, targetPath: string): string | null {
  if (zip.files[targetPath] && !zip.files[targetPath].dir) return targetPath;
  const lower = targetPath.toLowerCase();
  for (const key of Object.keys(zip.files)) {
    if (!zip.files[key].dir && key.toLowerCase() === lower) {
      return key;
    }
  }
  return null;
}

function isUnsupportedAppleAudio(href: string, mediaType: string): boolean {
  const lowerHref = href.toLowerCase().split('?')[0].split('#')[0];
  const lowerMime = mediaType.toLowerCase();
  return (
    lowerMime.includes('ogg') ||
    lowerMime.includes('opus') ||
    lowerMime.includes('webm') ||
    lowerMime.includes('flac') ||
    lowerMime.includes('wav') ||
    /\.(ogg|oga|opus|webm|flac|wav)$/.test(lowerHref)
  );
}

function isAudioHrefOrMime(href: string, mediaType: string): boolean {
  const lowerHref = href.toLowerCase().split('?')[0].split('#')[0];
  const lowerMime = mediaType.toLowerCase();
  return (
    lowerMime.startsWith('audio/') ||
    /\.(mp3|m4a|mp4|aac|ogg|oga|opus|wav|flac|webm)$/.test(lowerHref)
  );
}

function parseSmilClockValue(raw: string | null): number | null {
  if (!raw) return null;
  const val = raw.trim();
  if (!val) return null;

  if (/^\d+(\.\d+)?s$/i.test(val)) {
    return parseFloat(val.slice(0, -1));
  }
  if (/^\d+(\.\d+)?ms$/i.test(val)) {
    return parseFloat(val.slice(0, -2)) / 1000;
  }
  if (/^\d+(\.\d+)?min$/i.test(val)) {
    return parseFloat(val.slice(0, -3)) * 60;
  }
  if (/^\d+(\.\d+)?h$/i.test(val)) {
    return parseFloat(val.slice(0, -1)) * 3600;
  }

  const parts = val.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return null;
}

function formatSmilDuration(totalSeconds: number): string {
  const clamped = Math.max(0.1, totalSeconds);
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const hh = String(hours).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  const ss = secs.toFixed(3).padStart(6, '0');
  return `${hh}:${mm}:${ss}`;
}

async function probeAudioDurationSeconds(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { shell: false, maxBuffer: 10 * 1024 * 1024 }
    );
    const parsed = parseFloat(stdout.trim());
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export async function convertEpubForAppleBooks(
  inputEpubPath: string,
  onProgress?: (message: string) => void
): Promise<AppleConversionResult> {
  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'epub-apple-'));
  const changes: string[] = [];
  let transcodedTracks = 0;

  try {
    onProgress?.('Leser og pakker ut EPUB-arkivet...');
    const rawBuffer = await fs.promises.readFile(inputEpubPath);
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(rawBuffer);
    } catch {
      throw new EpubConversionError('Ugyldig EPUB/ZIP-fil som ikke kunne åpnes.');
    }

    const containerKey = findZipEntryKeyCaseAware(zip, 'META-INF/container.xml');
    if (!containerKey) {
      throw new EpubConversionError('EPUB-filen mangler META-INF/container.xml.');
    }

    const parser = new DOMParser();
    const serializer = new XMLSerializer();

    const containerXml = await zip.files[containerKey].async('string');
    const containerDoc = parser.parseFromString(containerXml, 'application/xml');
    const rootfiles = findElementsByLocalName(containerDoc, 'rootfile');
    const opfPath = rootfiles[0]?.getAttribute('full-path');
    if (!opfPath) {
      throw new EpubConversionError('Finner ikke OPF-pakkefilen i container.xml.');
    }

    const opfKey = findZipEntryKeyCaseAware(zip, opfPath);
    if (!opfKey) {
      throw new EpubConversionError(`OPF-filen (${opfPath}) mangler i arkivet.`);
    }

    const opfDir = opfKey.includes('/')
      ? opfKey.slice(0, opfKey.lastIndexOf('/'))
      : '';
    const opfXml = await zip.files[opfKey].async('string');
    const opfDoc = parser.parseFromString(opfXml, 'application/xml');

    const packageEl =
      findElementsByLocalName(opfDoc, 'package')[0] || opfDoc.documentElement;
    if (!packageEl) {
      throw new EpubConversionError('Ugyldig OPF XML-struktur.');
    }

    // 1. Ensure EPUB 3.0 version
    const currentVersion = (packageEl.getAttribute('version') || '').trim();
    if (!currentVersion || !currentVersion.startsWith('3')) {
      packageEl.setAttribute('version', '3.0');
      changes.push(`Oppdaterte EPUB-versjon fra ${currentVersion || 'ukjent'} til 3.0`);
    }

    const manifestItems = findElementsByLocalName(opfDoc, 'item');
    const smilItems = manifestItems.filter((item) => {
      const mt = (item.getAttribute('media-type') || '').toLowerCase();
      const href = (item.getAttribute('href') || '').toLowerCase();
      return mt === 'application/smil+xml' || href.endsWith('.smil');
    });

    const manifestAudioItems = manifestItems.filter((item) =>
      isAudioHrefOrMime(item.getAttribute('href') || '', item.getAttribute('media-type') || '')
    );

    if (smilItems.length === 0 || manifestAudioItems.length === 0) {
      // Check SMIL files even if audio wasn't declared in manifest
      if (smilItems.length === 0) {
        throw new EpubConversionError(
          'EPUB-filen mangler Media Overlay (.smil)-filer og lydspor. En ren tekstbok uten opplesning kan ikke konverteres til lydbok automatisk.'
        );
      }
    }

    // 2. Transcode unsupported local audio files (.ogg, .opus, .webm, .flac, .wav -> .mp3)
    // Track path rewrites: oldZipPath -> newZipPath
    const audioPathRewrites = new Map<string, string>();
    const audioDurationCache = new Map<string, number>();

    let fileCounter = 0;

    const ensureAudioCompatible = async (zipEntryKey: string, mediaType: string) => {
      const entry = zip.files[zipEntryKey];
      if (!entry || entry.dir) return zipEntryKey;

      const extMatch = zipEntryKey.match(/\.([a-zA-Z0-9]+)$/);
      const ext = (extMatch?.[1] || 'bin').toLowerCase();

      if (!isUnsupportedAppleAudio(zipEntryKey, mediaType)) {
        // Already MP3/AAC/M4A — still probe duration if needed later
        return zipEntryKey;
      }

      if (audioPathRewrites.has(zipEntryKey)) {
        return audioPathRewrites.get(zipEntryKey)!;
      }

      fileCounter += 1;
      onProgress?.(`Konverterer lydspor ${transcodedTracks + 1} til MP3...`);
      const safeSrcPath = path.resolve(workDir, `in_${fileCounter}.${ext}`);
      const safeOutPath = path.resolve(workDir, `out_${fileCounter}.mp3`);
      if (
        !safeSrcPath.startsWith(workDir + path.sep) ||
        !safeOutPath.startsWith(workDir + path.sep)
      ) {
        throw new EpubConversionError('Ugyldig filbane under konvertering.', 500);
      }

      const audioBuf = await entry.async('nodebuffer');
      await fs.promises.writeFile(safeSrcPath, audioBuf);

      await execFileAsync(
        'ffmpeg',
        [
          '-nostdin',
          '-loglevel',
          'error',
          '-y',
          '-i',
          safeSrcPath,
          '-vn',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '128k',
          safeOutPath,
        ],
        { shell: false, maxBuffer: 20 * 1024 * 1024 }
      );

      const convertedBuf = await fs.promises.readFile(safeOutPath);
      const dur = await probeAudioDurationSeconds(safeOutPath);
      await fs.promises.unlink(safeSrcPath).catch(() => {});
      await fs.promises.unlink(safeOutPath).catch(() => {});

      const baseNewPath = zipEntryKey.replace(/\.[^/.]+$/, '') + '.mp3';
      let targetZipKey = baseNewPath;
      if (zip.files[targetZipKey] && targetZipKey !== zipEntryKey) {
        targetZipKey = zipEntryKey.replace(/\.[^/.]+$/, '_apple.mp3');
      }

      zip.file(targetZipKey, convertedBuf);
      if (targetZipKey !== zipEntryKey) {
        zip.remove(zipEntryKey);
      }

      audioPathRewrites.set(zipEntryKey, targetZipKey);
      audioDurationCache.set(targetZipKey, dur);
      transcodedTracks += 1;
      return targetZipKey;
    };

    for (const item of manifestAudioItems) {
      const href = item.getAttribute('href') || '';
      const mt = item.getAttribute('media-type') || '';
      if (/^https?:\/\//i.test(href)) {
        throw new EpubConversionError(
          'EPUB-filen bruker eksterne HTTP-lydlenker som ikke kan pakkes om trygt på serveren.'
        );
      }
      const fullAudioPath = resolveRelativePath(opfDir, href);
      const entryKey = findZipEntryKeyCaseAware(zip, fullAudioPath);
      if (!entryKey) continue;

      if (isUnsupportedAppleAudio(href, mt)) {
        const newZipKey = await ensureAudioCompatible(entryKey, mt);
        const newRelativeHref = makeRelativePath(opfDir, newZipKey);
        item.setAttribute('href', newRelativeHref);
        item.setAttribute('media-type', 'audio/mpeg');
      }
    }

    if (transcodedTracks > 0) {
      changes.push(`Konverterte ${transcodedTracks} lydspor til Apple-kompatibel MP3`);
    }

    onProgress?.('Oppdaterer Media Overlay (.smil) og beregner varighet...');

    // 3. Inspect/rewrite SMIL files & compute durations + XHTML media-overlay links
    const smilDurations = new Map<string, number>(); // smilId -> seconds
    const xhtmlToSmilId = new Map<string, string>(); // xhtmlFullPath -> smilId
    let updatedSmilAudioRefs = 0;

    for (const smilItem of smilItems) {
      const smilId = smilItem.getAttribute('id') || '';
      const smilHref = smilItem.getAttribute('href') || '';
      const fullSmilPath = resolveRelativePath(opfDir, smilHref);
      const smilEntryKey = findZipEntryKeyCaseAware(zip, fullSmilPath);
      if (!smilEntryKey) continue;

      const smilDir = smilEntryKey.includes('/')
        ? smilEntryKey.slice(0, smilEntryKey.lastIndexOf('/'))
        : '';
      const smilXml = await zip.files[smilEntryKey].async('string');
      const smilDoc = parser.parseFromString(smilXml, 'application/xml');
      let smilModified = false;

      // Map XHTML text targets to this SMIL id
      if (smilId) {
        const textEls = findElementsByLocalName(smilDoc, 'text');
        for (const tEl of textEls) {
          const textSrc = tEl.getAttribute('src') || '';
          if (textSrc && !/^https?:\/\//i.test(textSrc)) {
            const fullTextPath = resolveRelativePath(smilDir, textSrc);
            if (!xhtmlToSmilId.has(fullTextPath)) {
              xhtmlToSmilId.set(fullTextPath, smilId);
            }
          }
        }
      }

      const audioEls = findElementsByLocalName(smilDoc, 'audio');
      let clipDurationSum = 0;
      let missingClipTimes = false;
      const referencedAudioKeys = new Set<string>();

      for (const aEl of audioEls) {
        const src = aEl.getAttribute('src') || '';
        if (!src) continue;
        if (/^https?:\/\//i.test(src)) {
          throw new EpubConversionError(
            'SMIL-filen refererer til ekstern HTTP-lydlenke som Apple Books ikke støtter.'
          );
        }

        const fullAudioPath = resolveRelativePath(smilDir, src);
        let resolvedAudioKey = findZipEntryKeyCaseAware(zip, fullAudioPath);

        if (!resolvedAudioKey && audioPathRewrites.has(fullAudioPath)) {
          resolvedAudioKey = audioPathRewrites.get(fullAudioPath)!;
        } else if (resolvedAudioKey && isUnsupportedAppleAudio(src, '')) {
          resolvedAudioKey = await ensureAudioCompatible(resolvedAudioKey, '');
        }

        if (resolvedAudioKey) {
          referencedAudioKeys.add(resolvedAudioKey);
          const expectedNewPath =
            audioPathRewrites.get(fullAudioPath) || resolvedAudioKey;
          if (audioPathRewrites.has(fullAudioPath) || expectedNewPath !== fullAudioPath) {
            const newRelSrc = makeRelativePath(smilDir, expectedNewPath);
            if (newRelSrc !== src) {
              aEl.setAttribute('src', newRelSrc);
              smilModified = true;
              updatedSmilAudioRefs += 1;
            }
          }
        }

        const begin = parseSmilClockValue(aEl.getAttribute('clipBegin'));
        const end = parseSmilClockValue(aEl.getAttribute('clipEnd'));
        if (begin !== null && end !== null && end > begin) {
          clipDurationSum += end - begin;
        } else {
          missingClipTimes = true;
        }
      }

      if (smilModified) {
        zip.file(smilEntryKey, serializer.serializeToString(smilDoc));
      }

      let smilTotalSec = clipDurationSum;
      if (smilTotalSec <= 0 || missingClipTimes) {
        let probedSum = 0;
        for (const aKey of referencedAudioKeys) {
          let cached = audioDurationCache.get(aKey);
          if (cached === undefined) {
            const audioEntry = zip.files[aKey];
            if (audioEntry && !audioEntry.dir) {
              fileCounter += 1;
              const ext = (aKey.split('.').pop() || 'mp3').replace(/[^a-zA-Z0-9]/g, '');
              const tmpProbe = path.resolve(workDir, `probe_${fileCounter}.${ext}`);
              if (tmpProbe.startsWith(workDir + path.sep)) {
                const buf = await audioEntry.async('nodebuffer');
                await fs.promises.writeFile(tmpProbe, buf);
                cached = await probeAudioDurationSeconds(tmpProbe);
                audioDurationCache.set(aKey, cached);
              }
            }
          }
          probedSum += cached || 0;
        }
        if (probedSum > smilTotalSec) {
          smilTotalSec = probedSum;
        }
      }

      if (smilId) {
        smilDurations.set(smilId, smilTotalSec > 0 ? smilTotalSec : 1);
      }
    }

    if (updatedSmilAudioRefs > 0) {
      changes.push(`Oppdaterte ${updatedSmilAudioRefs} lydreferanser i Media Overlay (.smil)`);
    }

    // 4. Ensure XHTML items reference their SMIL overlay via media-overlay="..."
    let linkedOverlays = 0;
    for (const item of manifestItems) {
      const mt = (item.getAttribute('media-type') || '').toLowerCase();
      if (mt !== 'application/xhtml+xml' && mt !== 'text/html') continue;
      if (item.getAttribute('media-overlay')) continue;
      const href = item.getAttribute('href') || '';
      const fullPath = resolveRelativePath(opfDir, href);
      const matchedSmilId = xhtmlToSmilId.get(fullPath);
      if (matchedSmilId) {
        item.setAttribute('media-overlay', matchedSmilId);
        linkedOverlays += 1;
      }
    }
    if (linkedOverlays > 0) {
      changes.push(`Koblet ${linkedOverlays} kapitler til Media Overlay i OPF`);
    }

    // 5. Ensure media:duration & media:active-class metadata exist in OPF
    const metadataEl = findElementsByLocalName(opfDoc, 'metadata')[0];
    if (metadataEl) {
      const existingMetas = findElementsByLocalName(metadataEl, 'meta');
      const hasTotalDuration = existingMetas.some(
        (m) =>
          (m.getAttribute('property') || '').toLowerCase() === 'media:duration' &&
          !m.getAttribute('refines')
      );

      let addedDurations = 0;
      let totalBookSeconds = 0;

      for (const [smilId, dur] of smilDurations.entries()) {
        totalBookSeconds += dur;
        const refineTarget = `#${smilId}`;
        const hasSmilMeta = existingMetas.some(
          (m) =>
            (m.getAttribute('property') || '').toLowerCase() === 'media:duration' &&
            m.getAttribute('refines') === refineTarget
        );
        if (!hasSmilMeta) {
          const metaEl = opfDoc.createElement('meta');
          metaEl.setAttribute('property', 'media:duration');
          metaEl.setAttribute('refines', refineTarget);
          metaEl.textContent = formatSmilDuration(dur);
          metadataEl.appendChild(metaEl);
          addedDurations += 1;
        }
      }

      if (!hasTotalDuration && smilDurations.size > 0) {
        const totalMeta = opfDoc.createElement('meta');
        totalMeta.setAttribute('property', 'media:duration');
        totalMeta.textContent = formatSmilDuration(totalBookSeconds);
        metadataEl.appendChild(totalMeta);
        addedDurations += 1;
      }

      if (addedDurations > 0) {
        changes.push('La til manglende media:duration-metadata for Apple Books');
      }

      const hasActiveClass = existingMetas.some(
        (m) => (m.getAttribute('property') || '').toLowerCase() === 'media:active-class'
      );
      if (!hasActiveClass) {
        const activeMeta = opfDoc.createElement('meta');
        activeMeta.setAttribute('property', 'media:active-class');
        activeMeta.textContent = '-epub-media-overlay-active';
        metadataEl.appendChild(activeMeta);
      }
    }

    // Write updated OPF back to ZIP
    zip.file(opfKey, serializer.serializeToString(opfDoc));

    // 6. Rebuild ZIP in a fresh archive so uncompressed mimetype is guaranteed to be the very first entry
    onProgress?.('Pakker ny Apple Books-kompatibel EPUB3-fil...');
    const outZip = new JSZip();
    outZip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    for (const [key, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      if (key.toLowerCase() === 'mimetype') continue;
      const content = await entry.async('nodebuffer');
      outZip.file(key, content);
    }
    changes.push('Pakket EPUB-arkivet på nytt med ukomprimert mimetype først');

    const outputBuffer = await outZip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    return {
      outputBuffer,
      changes,
      transcodedTracks,
    };
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
