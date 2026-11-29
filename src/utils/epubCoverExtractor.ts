/**
 * Pure-browser EPUB metadata, cover image & Apple Books Media Overlay compatibility analyzer
 * using standard Web APIs (DataView + DecompressionStream + DOMParser).
 */

export interface AppleCompatibilityReport {
  compatible: boolean;
  issues: string[];
}

export interface ExtractedEpubInfo {
  coverFile?: File;
  title?: string;
  author?: string;
  appleReport: AppleCompatibilityReport;
}

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}

function readUint16LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32LE(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

function parseZipDirectory(buffer: ArrayBuffer): Map<string, ZipEntry> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const entries = new Map<string, ZipEntry>();

  // Locate End of Central Directory (0x06054b50) within last 64KB
  const minOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return entries;

  const centralDirSize = readUint32LE(view, eocdOffset + 12);
  const centralDirOffset = readUint32LE(view, eocdOffset + 16);
  if (centralDirOffset === 0xffffffff || centralDirSize === 0xffffffff) {
    return entries;
  }

  const decoder = new TextDecoder('utf-8');
  let ptr = centralDirOffset;
  const endPtr = Math.min(bytes.length, centralDirOffset + centralDirSize);

  while (ptr + 46 <= endPtr) {
    const sig = readUint32LE(view, ptr);
    if (sig !== 0x02014b50) break;

    const method = readUint16LE(view, ptr + 10);
    const compressedSize = readUint32LE(view, ptr + 20);
    const fileNameLen = readUint16LE(view, ptr + 28);
    const extraLen = readUint16LE(view, ptr + 30);
    const commentLen = readUint16LE(view, ptr + 32);
    const localHeaderOffset = readUint32LE(view, ptr + 42);

    const nameStart = ptr + 46;
    const nameEnd = nameStart + fileNameLen;
    if (nameEnd > bytes.length) break;

    const name = decoder.decode(bytes.subarray(nameStart, nameEnd));
    entries.set(name, { name, method, compressedSize, localHeaderOffset });

    ptr = nameEnd + extraLen + commentLen;
  }

  return entries;
}

async function extractZipEntryBytes(
  buffer: ArrayBuffer,
  entry: ZipEntry
): Promise<Uint8Array | null> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const offset = entry.localHeaderOffset;

  if (offset + 30 > bytes.length) return null;
  if (readUint32LE(view, offset) !== 0x04034b50) return null;

  const fileNameLen = readUint16LE(view, offset + 26);
  const extraLen = readUint16LE(view, offset + 28);
  const dataStart = offset + 30 + fileNameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) return null;

  const compressed = bytes.subarray(dataStart, dataEnd);

  if (entry.method === 0) {
    return compressed;
  }

  if (entry.method === 8 && typeof DecompressionStream !== 'undefined') {
    const copy = new Uint8Array(compressed.length);
    copy.set(compressed);
    const stream = new Blob([copy])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const decompressedBuffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(decompressedBuffer);
  }

  return null;
}

function resolveRelativePath(baseDir: string, relativeHref: string): string {
  let cleanHref = relativeHref.split('#')[0].split('?')[0];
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

function findEntryCaseAware(
  entries: Map<string, ZipEntry>,
  targetPath: string
): ZipEntry | undefined {
  const direct = entries.get(targetPath);
  if (direct) return direct;
  const lower = targetPath.toLowerCase();
  for (const [k, v] of entries.entries()) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

function detectUnsupportedAudioFormat(href: string, mediaType: string): string | null {
  const lowerHref = href.toLowerCase().split('?')[0].split('#')[0];
  const lowerMime = mediaType.toLowerCase();

  // Apple Books supports MP3 (audio/mpeg) and AAC/M4A (audio/mp4, audio/aac, audio/x-m4a)
  if (lowerMime.includes('ogg') || lowerHref.endsWith('.ogg') || lowerHref.endsWith('.oga')) {
    return '.ogg';
  }
  if (lowerMime.includes('opus') || lowerHref.endsWith('.opus')) {
    return '.opus';
  }
  if (lowerMime.includes('webm') || lowerHref.endsWith('.webm')) {
    return '.webm';
  }
  if (lowerMime.includes('flac') || lowerHref.endsWith('.flac')) {
    return '.flac';
  }
  if (lowerMime.includes('wav') || lowerHref.endsWith('.wav')) {
    return '.wav';
  }
  return null;
}

export async function extractEpubMetadataAndCover(
  file: File
): Promise<ExtractedEpubInfo | null> {
  const issues: string[] = [];

  try {
    const buffer = await file.arrayBuffer();
    const entries = parseZipDirectory(buffer);
    if (entries.size === 0) {
      return {
        appleReport: {
          compatible: false,
          issues: ['Filen ser ikke ut til å være et gyldig EPUB/ZIP-arkiv.'],
        },
      };
    }

    const decoder = new TextDecoder('utf-8');

    // 1. Strict EPUB / Apple Books mimetype check
    const mimetypeEntry = entries.get('mimetype') || findEntryCaseAware(entries, 'mimetype');
    if (!mimetypeEntry) {
      issues.push('Mangler mimetype-fil i EPUB-arkivet (Apple Books krever dette).');
    } else {
      if (mimetypeEntry.method !== 0 || mimetypeEntry.localHeaderOffset !== 0) {
        issues.push(
          'Mimetype-filen er komprimert eller ikke plassert først i EPUB-arkivet — Apple Books kan nekte å åpne boken.'
        );
      }
      const mimeBytes = await extractZipEntryBytes(buffer, mimetypeEntry);
      if (mimeBytes) {
        const mimeText = decoder.decode(mimeBytes).trim();
        if (mimeText !== 'application/epub+zip') {
          issues.push(
            `Ugyldig mimetype («${mimeText}») — Apple Books krever «application/epub+zip».`
          );
        }
      }
    }

    // 2. Locate container.xml -> package .opf
    const containerEntry = findEntryCaseAware(entries, 'META-INF/container.xml');
    if (!containerEntry) {
      issues.push('Mangler META-INF/container.xml (ugyldig EPUB-struktur for Apple Books).');
      return { appleReport: { compatible: false, issues } };
    }

    const containerBytes = await extractZipEntryBytes(buffer, containerEntry);
    if (!containerBytes) {
      issues.push('Kunne ikke lese META-INF/container.xml.');
      return { appleReport: { compatible: false, issues } };
    }

    const containerXml = decoder.decode(containerBytes);
    const parser = new DOMParser();
    const containerDoc = parser.parseFromString(containerXml, 'application/xml');
    const rootfileEl = containerDoc.querySelector('rootfile[full-path]');
    const opfPath = rootfileEl?.getAttribute('full-path');
    if (!opfPath) {
      issues.push('Finner ikke OPF-pakkefilen i container.xml.');
      return { appleReport: { compatible: false, issues } };
    }

    const opfEntry = findEntryCaseAware(entries, opfPath);
    if (!opfEntry) {
      issues.push(`OPF-filen (${opfPath}) mangler inne i EPUB-arkivet.`);
      return { appleReport: { compatible: false, issues } };
    }

    const opfBytes = await extractZipEntryBytes(buffer, opfEntry);
    if (!opfBytes) {
      issues.push('Kunne ikke pakke ut OPF-metadata fra EPUB-filen.');
      return { appleReport: { compatible: false, issues } };
    }

    const opfXml = decoder.decode(opfBytes);
    const opfDoc = parser.parseFromString(opfXml, 'application/xml');
    const opfDir = opfPath.includes('/')
      ? opfPath.slice(0, opfPath.lastIndexOf('/'))
      : '';

    const titleEl =
      opfDoc.getElementsByTagNameNS('*', 'title')[0] || opfDoc.querySelector('title');
    const creatorEl =
      opfDoc.getElementsByTagNameNS('*', 'creator')[0] || opfDoc.querySelector('creator');

    const title = titleEl?.textContent?.trim() || undefined;
    const author = creatorEl?.textContent?.trim() || undefined;

    // 3. EPUB version check (Apple Books requires EPUB 3.x for Media Overlay)
    const packageEl = opfDoc.querySelector('package') || opfDoc.documentElement;
    const epubVersion = (packageEl?.getAttribute('version') || '').trim();
    if (!epubVersion || !epubVersion.startsWith('3')) {
      issues.push(
        `EPUB-versjon ${epubVersion || 'ukjent'} funnet — Apple Books støtter kun Media Overlay i EPUB 3.0 eller nyere.`
      );
    }

    const items = Array.from(opfDoc.querySelectorAll('manifest > item, item'));

    // 4. Media Overlay SMIL & XHTML link check
    const smilItems = items.filter((item) => {
      const mt = (item.getAttribute('media-type') || '').toLowerCase();
      const href = (item.getAttribute('href') || '').toLowerCase();
      return mt === 'application/smil+xml' || href.endsWith('.smil');
    });

    const overlayLinkedItems = items.filter((item) =>
      Boolean(item.getAttribute('media-overlay'))
    );

    if (smilItems.length === 0 || overlayLinkedItems.length === 0) {
      issues.push(
        'Mangler EPUB3 Media Overlay (.smil-filer eller media-overlay-kobling) — Apple Books åpner den kun som vanlig tekstbok uten opplesning.'
      );
    }

    // 5. media:duration metadata check (required by Apple Books for Read Aloud / Media Overlay)
    const metas = Array.from(opfDoc.querySelectorAll('metadata > meta, meta'));
    const hasMediaDuration = metas.some(
      (m) => (m.getAttribute('property') || '').toLowerCase() === 'media:duration'
    );
    if (smilItems.length > 0 && !hasMediaDuration) {
      issues.push(
        'Mangler «media:duration»-metadata i OPF — Apple Books krever varighetsmetadata for å vise avspiller.'
      );
    }

    // 6. Audio format & local bundling check (manifest + sample SMIL files)
    const audioItems = items.filter((item) => {
      const mt = (item.getAttribute('media-type') || '').toLowerCase();
      const href = (item.getAttribute('href') || '').toLowerCase();
      return (
        mt.startsWith('audio/') ||
        /\.(mp3|m4a|mp4|aac|ogg|oga|opus|wav|flac|webm)(\?.*)?$/i.test(href)
      );
    });

    const unsupportedFormats = new Set<string>();
    let hasRemoteAudio = false;
    let totalAudioRefs = audioItems.length;

    for (const audioItem of audioItems) {
      const href = audioItem.getAttribute('href') || '';
      const mt = audioItem.getAttribute('media-type') || '';
      if (/^https?:\/\//i.test(href)) {
        hasRemoteAudio = true;
      }
      const badFmt = detectUnsupportedAudioFormat(href, mt);
      if (badFmt) unsupportedFormats.add(badFmt);
    }

    // Also inspect first few SMIL files to catch unmanifested remote audio or unsupported codecs
    for (const smilItem of smilItems.slice(0, 5)) {
      const smilHref = smilItem.getAttribute('href');
      if (!smilHref) continue;
      const smilPath = resolveRelativePath(opfDir, smilHref);
      const smilEntry = findEntryCaseAware(entries, smilPath);
      if (!smilEntry) continue;
      const smilBytes = await extractZipEntryBytes(buffer, smilEntry);
      if (!smilBytes) continue;
      const smilDoc = parser.parseFromString(decoder.decode(smilBytes), 'application/xml');
      const smilAudios = Array.from(smilDoc.querySelectorAll('audio'));
      for (const sa of smilAudios) {
        const src = sa.getAttribute('src') || '';
        if (!src) continue;
        totalAudioRefs += 1;
        if (/^https?:\/\//i.test(src)) {
          hasRemoteAudio = true;
        }
        const badFmt = detectUnsupportedAudioFormat(src, '');
        if (badFmt) unsupportedFormats.add(badFmt);
      }
    }

    if (totalAudioRefs === 0) {
      issues.push(
        'Ingen lydfiler funnet i EPUB-en — Apple Books har ingenting å spille av.'
      );
    }
    if (hasRemoteAudio) {
      issues.push(
        'Ekstern lydlenke funnet i EPUB-en — Apple Books krever at lydsporene ligger lokalt inne i EPUB-filen.'
      );
    }
    if (unsupportedFormats.size > 0) {
      issues.push(
        `Lydformatet (${Array.from(unsupportedFormats).join(', ')}) støttes ikke av Apple Books — Apple krever MP3 eller AAC/M4A.`
      );
    }

    // 7. Extract cover image (Strategy 1 -> 3)
    let coverItem = items.find((item) => {
      const props = (item.getAttribute('properties') || '').split(/\s+/);
      return props.includes('cover-image');
    });

    if (!coverItem) {
      const metaCover = metas.find(
        (m) => m.getAttribute('name')?.toLowerCase() === 'cover'
      );
      const coverId = metaCover?.getAttribute('content');
      if (coverId) {
        coverItem = items.find((item) => item.getAttribute('id') === coverId);
      }
    }

    if (!coverItem) {
      coverItem = items.find((item) => {
        const mediaType = item.getAttribute('media-type') || '';
        const id = (item.getAttribute('id') || '').toLowerCase();
        const href = (item.getAttribute('href') || '').toLowerCase();
        return (
          mediaType.startsWith('image/') &&
          (id.includes('cover') || href.includes('cover'))
        );
      });
    }

    let coverFile: File | undefined;
    const href = coverItem?.getAttribute('href');
    if (href) {
      const resolvedPath = resolveRelativePath(opfDir, href);
      const coverEntry = findEntryCaseAware(entries, resolvedPath);
      if (coverEntry) {
        const coverBytes = await extractZipEntryBytes(buffer, coverEntry);
        if (coverBytes && coverBytes.length > 0) {
          const mediaType =
            coverItem?.getAttribute('media-type') ||
            (resolvedPath.toLowerCase().endsWith('.png')
              ? 'image/png'
              : resolvedPath.toLowerCase().endsWith('.webp')
              ? 'image/webp'
              : 'image/jpeg');
          const ext = mediaType.includes('png')
            ? 'png'
            : mediaType.includes('webp')
            ? 'webp'
            : 'jpg';
          const rawName = resolvedPath.split('/').pop() || `cover.${ext}`;
          const safeCopy = new Uint8Array(coverBytes.length);
          safeCopy.set(coverBytes);
          coverFile = new File([safeCopy], rawName, { type: mediaType });
        }
      }
    }

    return {
      coverFile,
      title,
      author,
      appleReport: {
        compatible: issues.length === 0,
        issues: issues.slice(0, 10),
      },
    };
  } catch {
    return {
      appleReport: {
        compatible: false,
        issues: ['Kunne ikke analysere EPUB-arkivet for Apple Books-støtte.'],
      },
    };
  }
}
