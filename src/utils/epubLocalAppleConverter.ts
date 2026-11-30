import JSZip from 'jszip';
import type { Mp3WorkerRequest, Mp3WorkerResponse } from '../workers/mp3EncodeWorker';

export interface LocalAppleConversionResult {
  convertedFile: File;
  changes: string[];
  transcodedTracks: number;
  workerCount: number;
  durationMs: number;
}

export interface WorkerPerformanceSnapshot {
  isRunning: boolean;
  phase: 'unpacking' | 'decoding' | 'encoding' | 'packaging' | 'done';
  totalThreads: number;
  activeThreads: number;
  cpuUsagePercent: number;
  perThreadLoad: number[];
  completedJobs: number;
  totalJobs: number;
  elapsedMs: number;
  lastMeasureMs: number;
}

export interface ClientProcessingCapabilities {
  hasWebWorkers: boolean;
  hasWebAudio: boolean;
  webglAvailable: boolean;
  isSoftwareRenderer: boolean;
  hardwareAccelerated: boolean;
  canRunClientSide: boolean;
  hardwareThreads: number;
  gpuRenderer: string | null;
  unsupportedReason: string | null;
  remediationSteps: string[];
}

export function detectClientProcessingCapabilities(): ClientProcessingCapabilities {
  const hasWebWorkers = typeof Worker !== 'undefined';
  const hasWebAudio =
    typeof window !== 'undefined' &&
    (typeof window.AudioContext !== 'undefined' ||
      typeof (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext !== 'undefined');
  const hardwareThreads =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? Math.max(1, navigator.hardwareConcurrency)
      : 1;

  let webglAvailable = false;
  let gpuRenderer: string | null = null;
  let isSoftwareRenderer = false;

  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const gl = (canvas.getContext('webgl2') ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
      if (gl) {
        webglAvailable = true;
        let rawRenderer = gl.getParameter(gl.RENDERER);
        const isFirefox =
          typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent);
        if (!isFirefox) {
          const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
          if (debugInfo) {
            rawRenderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || rawRenderer;
          }
        }
        if (typeof rawRenderer === 'string' && rawRenderer.trim()) {
          gpuRenderer = rawRenderer.trim();
          isSoftwareRenderer =
            /swiftshader|llvmpipe|softpipe|software|microsoft basic render|mesa offscreen/i.test(
              gpuRenderer
            );
        }
        canvas.width = 0;
        canvas.height = 0;
      }
    } catch {
      webglAvailable = false;
    }
  }

  const canRunClientSide = hasWebWorkers && hasWebAudio;
  const hardwareAccelerated = canRunClientSide && webglAvailable && !isSoftwareRenderer;

  let unsupportedReason: string | null = null;
  let remediationSteps: string[] = [];

  if (!hasWebWorkers && !hasWebAudio) {
    unsupportedReason =
      'Nettleseren støtter ikke Web Workers eller Web Audio API for lokal lydkonvertering.';
    remediationSteps = [
      'Bruk en oppdatert versjon av Chrome, Edge, Safari eller Firefox.',
      'Kontroller at personvernutvidelser eller nettleserinnstillinger ikke blokkerer Web Workers eller lydbehandling.',
    ];
  } else if (!hasWebWorkers) {
    unsupportedReason = 'Web Workers er deaktivert eller ikke støttet i denne nettleseren.';
    remediationSteps = [
      'Slå av utvidelser som blokkerer bakgrunnstråder (Web Workers), og last inn siden på nytt.',
      'Bruk en moderne nettleser (Chrome, Edge, Safari eller Firefox).',
    ];
  } else if (!hasWebAudio) {
    unsupportedReason = 'Web Audio API er ikke tilgjengelig for lokal lyddekoding.';
    remediationSteps = [
      'Aktiver lyd og Web Audio i nettleserens nettstedstillatelser.',
      'Oppdater nettleseren eller prøv en annen nettleser på PC/Mac.',
    ];
  } else if (!webglAvailable || isSoftwareRenderer) {
    unsupportedReason = !webglAvailable
      ? 'WebGL-maskinvareakselerasjon er deaktivert eller utilgjengelig i nettleseren.'
      : `Nettleseren bruker programvaregjengivelse (${gpuRenderer || 'Software WebGL'}) uten GPU-maskinvareakselerasjon.`;
    remediationSteps = [
      'Åpne nettleserinnstillingene og aktiver «Bruk maskinvareakselerasjon når tilgjengelig» (Hardware Acceleration).',
      'Oppdater skjermkortdriverne (GPU) og start nettleseren på nytt.',
      'Lokal CPU-prosessering via Web Workers brukes fortsatt, eller du kan slå av «Client-Side Processing» for skybasert prosessering.',
    ];
  }

  return {
    hasWebWorkers,
    hasWebAudio,
    webglAvailable,
    isSoftwareRenderer,
    hardwareAccelerated,
    canRunClientSide,
    hardwareThreads,
    gpuRenderer,
    unsupportedReason,
    remediationSteps,
  };
}


function findElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const all = root.getElementsByTagName('*');
  const out: Element[] = [];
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
    // Keep original if malformed URI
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

  if (/^\d+(\.\d+)?s$/i.test(val)) return parseFloat(val.slice(0, -1));
  if (/^\d+(\.\d+)?ms$/i.test(val)) return parseFloat(val.slice(0, -2)) / 1000;
  if (/^\d+(\.\d+)?min$/i.test(val)) return parseFloat(val.slice(0, -3)) * 60;
  if (/^\d+(\.\d+)?h$/i.test(val)) return parseFloat(val.slice(0, -1)) * 3600;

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

function buildAppleConvertedFileName(originalName: string): string {
  const trimmed = (originalName || 'lydbok.epub').trim();
  const withoutExt = trimmed.replace(/\.epub$/i, '');
  const base = withoutExt.endsWith('_apple') ? withoutExt : `${withoutExt}_apple`;
  return `${base}.epub`;
}

function createAudioDecodeContext(): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Nettleseren støtter ikke lokal lyddekoding (Web Audio API). Bruk server-konvertering i stedet.');
  }
  try {
    // 44100 Hz guarantees valid MPEG-1 Layer 3 sample rate even on 96kHz/192kHz sound cards
    return new AudioCtx({ sampleRate: 44100 });
  } catch {
    return new AudioCtx();
  }
}

async function ensureValidMp3SampleRate(decoded: AudioBuffer): Promise<AudioBuffer> {
  const validRates = [32000, 44100, 48000];
  if (validRates.includes(decoded.sampleRate)) {
    return decoded;
  }
  const targetRate = 44100;
  const targetLen = Math.max(1, Math.ceil(decoded.duration * targetRate));
  const offline = new OfflineAudioContext(
    Math.min(2, decoded.numberOfChannels),
    targetLen,
    targetRate
  );
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

class Mp3WorkerPool {
  private workers: Worker[] = [];
  private idle: Worker[] = [];
  private waiters: Array<(w: Worker) => void> = [];
  private workerIndexMap = new WeakMap<Worker, number>();
  private activeStarts: Array<number | null> = [];
  private completedIntervals: Array<Array<{ start: number; end: number }>> = [];
  private nextJobId = 1;
  public completedJobs = 0;
  public totalJobs = 0;
  public lastMeasureMs = 0;
  private onStateChange?: () => void;

  constructor(public readonly size: number, onStateChange?: () => void) {
    this.onStateChange = onStateChange;
    this.activeStarts = Array(size).fill(null);
    this.completedIntervals = Array.from({ length: size }, () => []);
    for (let i = 0; i < size; i++) {
      const worker = new Worker(new URL('../workers/mp3EncodeWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.workerIndexMap.set(worker, i);
      this.workers.push(worker);
      this.idle.push(worker);
    }
  }

  private acquire(): Promise<Worker> {
    const w = this.idle.pop();
    if (w) return Promise.resolve(w);
    return new Promise((resolve) => {
      this.waiters.push(resolve);
    });
  }

  private release(worker: Worker) {
    const next = this.waiters.shift();
    if (next) {
      next(worker);
    } else {
      this.idle.push(worker);
    }
  }

  getMetrics(now = performance.now()): {
    activeThreads: number;
    cpuUsagePercent: number;
    perThreadLoad: number[];
    completedJobs: number;
    totalJobs: number;
    lastMeasureMs: number;
  } {
    const windowMs = 1000;
    const windowStart = now - windowMs;
    let activeThreads = 0;
    const perThreadLoad: number[] = [];

    for (let i = 0; i < this.size; i++) {
      const activeStart = this.activeStarts[i];
      if (activeStart !== null) activeThreads += 1;

      const intervals = this.completedIntervals[i];
      // Prune intervals older than windowStart
      while (intervals.length > 0 && intervals[0].end < windowStart) {
        intervals.shift();
      }

      let busyMs = 0;
      for (const iv of intervals) {
        const s = Math.max(windowStart, iv.start);
        const e = Math.min(now, iv.end);
        if (e > s) busyMs += e - s;
      }
      if (activeStart !== null) {
        const s = Math.max(windowStart, activeStart);
        if (now > s) busyMs += now - s;
      }

      const pct = Math.min(100, Math.round((busyMs / windowMs) * 100));
      perThreadLoad.push(pct);
    }

    const avgLoad =
      perThreadLoad.length > 0
        ? Math.round(perThreadLoad.reduce((a, b) => a + b, 0) / perThreadLoad.length)
        : 0;

    return {
      activeThreads,
      cpuUsagePercent: avgLoad,
      perThreadLoad,
      completedJobs: this.completedJobs,
      totalJobs: this.totalJobs,
      lastMeasureMs: this.lastMeasureMs,
    };
  }

  async encodePcmToMp3(
    channels: number,
    sampleRate: number,
    leftPcm: Float32Array,
    rightPcm?: Float32Array,
    kbps = 128,
    options?: { skipFlush?: boolean; skipFirstFrame?: boolean }
  ): Promise<Uint8Array> {
    const worker = await this.acquire();
    const workerIdx = this.workerIndexMap.get(worker) ?? 0;
    const jobId = this.nextJobId++;
    const jobStart = performance.now();
    const startMark = `epub-worker-${workerIdx}-start-${jobId}`;
    const endMark = `epub-worker-${workerIdx}-end-${jobId}`;

    this.activeStarts[workerIdx] = jobStart;
    try {
      performance.mark(startMark);
    } catch {
      // Ignore if mark fails
    }
    this.onStateChange?.();

    return new Promise<Uint8Array>((resolve, reject) => {
      const cleanup = () => {
        const jobEnd = performance.now();
        this.activeStarts[workerIdx] = null;
        this.completedIntervals[workerIdx].push({ start: jobStart, end: jobEnd });
        try {
          performance.mark(endMark);
          const measure = performance.measure(
            `epub-worker-encode-t${workerIdx}`,
            startMark,
            endMark
          );
          if (measure && this.lastMeasureMs === 0) {
            this.lastMeasureMs = Math.round(measure.duration * 100) / 100;
          }
          performance.clearMarks(startMark);
          performance.clearMarks(endMark);
        } catch {
          // Ignore performance measure errors
        }
        worker.onmessage = null;
        worker.onerror = null;
        this.release(worker);
        this.onStateChange?.();
      };

      worker.onmessage = (e: MessageEvent<Mp3WorkerResponse>) => {
        if (e.data.jobId !== jobId) return;
        if (typeof e.data.encodeDurationMs === 'number') {
          this.lastMeasureMs = e.data.encodeDurationMs;
        }
        this.completedJobs += 1;
        cleanup();
        if (e.data.error || !e.data.mp3Buffer) {
          reject(new Error(e.data.error || 'Lokal MP3-koding feilet.'));
          return;
        }
        resolve(new Uint8Array(e.data.mp3Buffer));
      };

      worker.onerror = (err) => {
        cleanup();
        reject(new Error(err.message || 'Feil i lokal Web Worker under MP3-koding.'));
      };

      const transfer: Transferable[] = [leftPcm.buffer];
      if (rightPcm) transfer.push(rightPcm.buffer);

      const payload: Mp3WorkerRequest = {
        jobId,
        channels,
        sampleRate,
        kbps,
        leftPcm,
        rightPcm,
        skipFlush: options?.skipFlush,
        skipFirstFrame: options?.skipFirstFrame,
      };
      worker.postMessage(payload, transfer);
    });
  }

  terminate() {
    for (const w of this.workers) {
      w.terminate();
    }
    this.workers = [];
    this.idle = [];
    this.waiters = [];
    this.activeStarts.fill(null);
  }
}

export async function convertEpubForAppleBooksLocally(
  file: File,
  onProgress?: (message: string) => void,
  onPerformanceUpdate?: (snapshot: WorkerPerformanceSnapshot) => void
): Promise<LocalAppleConversionResult> {
  const startedAt = performance.now();
  const changes: string[] = [];

  try {
    performance.mark('epub-conversion-start');
  } catch {
    // Ignore
  }

  const hardwareThreads =
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4;
  const workerCount = Math.max(1, Math.min(hardwareThreads, 8));

  onProgress?.(`Pakker ut EPUB lokalt (${workerCount} CPU-tråder tilgjengelig)...`);
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer());
  } catch {
    throw new Error('Ugyldig EPUB/ZIP-fil som ikke kunne åpnes.');
  }

  const containerKey = findZipEntryKeyCaseAware(zip, 'META-INF/container.xml');
  if (!containerKey) {
    throw new Error('EPUB-filen mangler META-INF/container.xml.');
  }

  const parser = new DOMParser();
  const serializer = new XMLSerializer();

  const containerXml = await zip.files[containerKey].async('string');
  const containerDoc = parser.parseFromString(containerXml, 'application/xml');
  const rootfiles = findElementsByLocalName(containerDoc, 'rootfile');
  const opfPath = rootfiles[0]?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('Finner ikke OPF-pakkefilen i container.xml.');
  }

  const opfKey = findZipEntryKeyCaseAware(zip, opfPath);
  if (!opfKey) {
    throw new Error(`OPF-filen (${opfPath}) mangler i arkivet.`);
  }

  const opfDir = opfKey.includes('/') ? opfKey.slice(0, opfKey.lastIndexOf('/')) : '';
  const opfXml = await zip.files[opfKey].async('string');
  const opfDoc = parser.parseFromString(opfXml, 'application/xml');
  const packageEl = findElementsByLocalName(opfDoc, 'package')[0] || opfDoc.documentElement;
  if (!packageEl) {
    throw new Error('Ugyldig OPF XML-struktur.');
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

  if (smilItems.length === 0) {
    throw new Error(
      'EPUB-filen mangler Media Overlay (.smil)-filer og lydspor. En ren tekstbok uten opplesning kan ikke konverteres til lydbok automatisk.'
    );
  }

  const manifestAudioItems = manifestItems.filter((item) =>
    isAudioHrefOrMime(item.getAttribute('href') || '', item.getAttribute('media-type') || '')
  );

  // Collect all unique unsupported audio entries referenced in OPF and SMIL
  interface AudioConvertTask {
    entryKey: string;
    targetKey: string;
  }
  const tasksMap = new Map<string, AudioConvertTask>();
  const audioPathRewrites = new Map<string, string>();
  const audioDurationCache = new Map<string, number>();

  for (const item of manifestAudioItems) {
    const href = item.getAttribute('href') || '';
    const mt = item.getAttribute('media-type') || '';
    if (/^https?:\/\//i.test(href)) {
      throw new Error(
        'EPUB-filen bruker eksterne HTTP-lydlenker som Apple Books ikke støtter.'
      );
    }
    const fullAudioPath = resolveRelativePath(opfDir, href);
    const entryKey = findZipEntryKeyCaseAware(zip, fullAudioPath);
    if (!entryKey) continue;

    if (isUnsupportedAppleAudio(href, mt) && !tasksMap.has(entryKey)) {
      let targetKey = entryKey.replace(/\.[^/.]+$/, '') + '.mp3';
      if (zip.files[targetKey] && targetKey !== entryKey) {
        targetKey = entryKey.replace(/\.[^/.]+$/, '_apple.mp3');
      }
      tasksMap.set(entryKey, { entryKey, targetKey });
      audioPathRewrites.set(entryKey, targetKey);
    }
  }

  // Also scan SMIL files for unmanifested audio tracks before parallel transcode
  const parsedSmils: Array<{
    smilId: string;
    smilEntryKey: string;
    smilDir: string;
    smilDoc: Document;
  }> = [];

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
    parsedSmils.push({ smilId, smilEntryKey, smilDir, smilDoc });

    const audioEls = findElementsByLocalName(smilDoc, 'audio');
    for (const aEl of audioEls) {
      const src = aEl.getAttribute('src') || '';
      if (!src) continue;
      if (/^https?:\/\//i.test(src)) {
        throw new Error(
          'SMIL-filen refererer til ekstern HTTP-lydlenke som Apple Books ikke støtter.'
        );
      }
      const fullAudioPath = resolveRelativePath(smilDir, src);
      const entryKey = findZipEntryKeyCaseAware(zip, fullAudioPath);
      if (entryKey && isUnsupportedAppleAudio(src, '') && !tasksMap.has(entryKey)) {
        let targetKey = entryKey.replace(/\.[^/.]+$/, '') + '.mp3';
        if (zip.files[targetKey] && targetKey !== entryKey) {
          targetKey = entryKey.replace(/\.[^/.]+$/, '_apple.mp3');
        }
        tasksMap.set(entryKey, { entryKey, targetKey });
        audioPathRewrites.set(entryKey, targetKey);
      }
    }
  }

  const tasks = Array.from(tasksMap.values());
  let transcodedTracks = 0;

  const audioCtx = createAudioDecodeContext();
  let currentPhase: WorkerPerformanceSnapshot['phase'] = 'unpacking';
  let pool: Mp3WorkerPool | null = null;

  const emitSnapshot = (isRunning = true) => {
    if (!onPerformanceUpdate) return;
    const now = performance.now();
    const metrics = pool
      ? pool.getMetrics(now)
      : {
          activeThreads: 0,
          cpuUsagePercent: 0,
          perThreadLoad: Array(workerCount).fill(0),
          completedJobs: 0,
          totalJobs: 0,
          lastMeasureMs: 0,
        };
    onPerformanceUpdate({
      isRunning,
      phase: currentPhase,
      totalThreads: workerCount,
      activeThreads: metrics.activeThreads,
      cpuUsagePercent: metrics.cpuUsagePercent,
      perThreadLoad: metrics.perThreadLoad,
      completedJobs: metrics.completedJobs,
      totalJobs: metrics.totalJobs,
      elapsedMs: Math.round(now - startedAt),
      lastMeasureMs: metrics.lastMeasureMs,
    });
  };

  pool = tasks.length > 0 ? new Mp3WorkerPool(workerCount, () => emitSnapshot(true)) : null;
  if (pool) {
    pool.totalJobs = tasks.length;
  }
  emitSnapshot(true);
  const perfInterval =
    typeof window !== 'undefined' && onPerformanceUpdate
      ? window.setInterval(() => emitSnapshot(true), 200)
      : null;

  try {
    if (tasks.length > 0 && pool) {
      currentPhase = 'decoding';
      emitSnapshot(true);
      let nextIdx = 0;
      let completed = 0;
      const threadLabel = `${pool.size} ${pool.size === 1 ? 'CPU-tråd' : 'CPU-tråder'}`;
      onProgress?.(
        `Starter lokal konvertering av ${tasks.length} lydspor med ${threadLabel}...`
      );

      const PCM_FRAME_SAMPLES = 1152;
      const splitAcrossWorkers = tasks.length < pool.size && pool.size > 1;

      const encodeDecodedTrack = async (
        validDecoded: AudioBuffer,
        trackNum: number
      ): Promise<Uint8Array> => {
        currentPhase = 'encoding';
        const channels = Math.min(2, validDecoded.numberOfChannels);
        const leftFull = validDecoded.getChannelData(0);
        const rightFull = channels === 2 ? validDecoded.getChannelData(1) : undefined;
        const totalSamples = validDecoded.length;
        const totalFrames = Math.floor(totalSamples / PCM_FRAME_SAMPLES);

        if (!splitAcrossWorkers || totalFrames < 32) {
          const leftPcm = new Float32Array(leftFull);
          const rightPcm = rightFull ? new Float32Array(rightFull) : undefined;
          return pool!.encodePcmToMp3(
            channels,
            validDecoded.sampleRate,
            leftPcm,
            rightPcm,
            128
          );
        }

        const desiredChunks = Math.max(pool!.size, Math.min(pool!.size * 3, Math.floor(totalFrames / 8)));
        const framesPerChunk = Math.max(4, Math.floor(totalFrames / desiredChunks));
        const chunkRanges: Array<{
          encStart: number;
          encEnd: number;
          skipFlush: boolean;
          skipFirstFrame: boolean;
        }> = [];

        let cursorFrame = 0;
        for (let c = 0; c < desiredChunks; c++) {
          const isFirst = c === 0;
          const nextFrame = cursorFrame + framesPerChunk;
          const isLast = c === desiredChunks - 1 || nextFrame + 4 >= totalFrames;

          const startSample = cursorFrame * PCM_FRAME_SAMPLES;
          const endSample = isLast ? totalSamples : nextFrame * PCM_FRAME_SAMPLES;
          const encStart = isFirst ? 0 : startSample - PCM_FRAME_SAMPLES;
          const encEnd = isLast ? totalSamples : Math.min(totalSamples, endSample + PCM_FRAME_SAMPLES);

          chunkRanges.push({
            encStart,
            encEnd,
            skipFlush: !isLast,
            skipFirstFrame: !isFirst,
          });

          if (isLast) break;
          cursorFrame = nextFrame;
        }

        if (pool) {
          pool.totalJobs = Math.max(pool.totalJobs, chunkRanges.length);
          emitSnapshot(true);
        }

        let chunksDone = 0;
        const totalChunks = chunkRanges.length;
        onProgress?.(
          `Konverterer lydspor ${trackNum}/${tasks.length} på ${threadLabel} (0%)...`
        );

        const encodedParts = await Promise.all(
          chunkRanges.map(async (range) => {
            const leftSlice = new Float32Array(leftFull.subarray(range.encStart, range.encEnd));
            const rightSlice = rightFull
              ? new Float32Array(rightFull.subarray(range.encStart, range.encEnd))
              : undefined;

            const part = await pool!.encodePcmToMp3(
              channels,
              validDecoded.sampleRate,
              leftSlice,
              rightSlice,
              128,
              {
                skipFlush: range.skipFlush,
                skipFirstFrame: range.skipFirstFrame,
              }
            );

            chunksDone += 1;
            const pct = Math.round((chunksDone / totalChunks) * 100);
            onProgress?.(
              `Konverterer lydspor ${trackNum}/${tasks.length} på ${threadLabel} (${pct}%)...`
            );
            return part;
          })
        );

        const totalMp3Bytes = encodedParts.reduce((sum, p) => sum + p.length, 0);
        const merged = new Uint8Array(totalMp3Bytes);
        let offset = 0;
        for (const part of encodedParts) {
          merged.set(part, offset);
          offset += part.length;
        }
        return merged;
      };

      const runWorkerLane = async () => {
        while (true) {
          const idx = nextIdx++;
          if (idx >= tasks.length) return;
          const task = tasks[idx];
          const entry = zip.files[task.entryKey];
          if (!entry || entry.dir) {
            completed += 1;
            continue;
          }

          if (splitAcrossWorkers) {
            onProgress?.(
              `Dekoder lydspor ${idx + 1}/${tasks.length} før parallell koding (${threadLabel})...`
            );
          }

          const rawAudio = await entry.async('arraybuffer');
          let decoded: AudioBuffer;
          try {
            decoded = await audioCtx.decodeAudioData(rawAudio.slice(0));
          } catch {
            throw new Error(
              `Nettleseren din klarte ikke å dekode lydformatet i «${task.entryKey}» lokalt. Prøv «Konverter på server» i stedet.`
            );
          }

          const validDecoded = await ensureValidMp3SampleRate(decoded);
          const mp3Bytes = await encodeDecodedTrack(validDecoded, idx + 1);

          zip.file(task.targetKey, mp3Bytes);
          if (task.targetKey !== task.entryKey) {
            zip.remove(task.entryKey);
          }
          audioDurationCache.set(task.targetKey, validDecoded.duration);

          completed += 1;
          transcodedTracks += 1;
          onProgress?.(
            `Konverterte ${completed} av ${tasks.length} lydspor lokalt (${threadLabel})...`
          );
        }
      };

      const laneCount = splitAcrossWorkers ? tasks.length : Math.min(pool.size, tasks.length);
      const lanes = Array.from({ length: laneCount }, () => runWorkerLane());
      await Promise.all(lanes);

      // Update OPF manifest audio items
      for (const item of manifestAudioItems) {
        const href = item.getAttribute('href') || '';
        const mt = item.getAttribute('media-type') || '';
        if (!isUnsupportedAppleAudio(href, mt)) continue;
        const fullAudioPath = resolveRelativePath(opfDir, href);
        const entryKey = findZipEntryKeyCaseAware(zip, fullAudioPath) || fullAudioPath;
        const newKey = audioPathRewrites.get(entryKey);
        if (newKey) {
          item.setAttribute('href', makeRelativePath(opfDir, newKey));
          item.setAttribute('media-type', 'audio/mpeg');
        }
      }

      if (transcodedTracks > 0) {
        changes.push(
          `Konverterte ${transcodedTracks} lydspor lokalt til MP3 (${threadLabel})`
        );
      }
    }

    onProgress?.('Oppdaterer Media Overlay (.smil) og varighetsmetadata...');

    // 3. Rewrite SMIL references & compute durations + XHTML -> SMIL mapping
    const smilDurations = new Map<string, number>();
    const xhtmlToSmilId = new Map<string, string>();
    let updatedSmilAudioRefs = 0;

    for (const { smilId, smilEntryKey, smilDir, smilDoc } of parsedSmils) {
      let smilModified = false;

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
        const fullAudioPath = resolveRelativePath(smilDir, src);
        const rewrittenKey =
          audioPathRewrites.get(fullAudioPath) ||
          findZipEntryKeyCaseAware(zip, fullAudioPath);

        if (rewrittenKey) {
          referencedAudioKeys.add(rewrittenKey);
          if (audioPathRewrites.has(fullAudioPath)) {
            const newRelSrc = makeRelativePath(smilDir, rewrittenKey);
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
        let decodedSum = 0;
        for (const aKey of referencedAudioKeys) {
          let cached = audioDurationCache.get(aKey);
          if (cached === undefined) {
            const audioEntry = zip.files[aKey];
            if (audioEntry && !audioEntry.dir) {
              try {
                const buf = await audioEntry.async('arraybuffer');
                const decoded = await audioCtx.decodeAudioData(buf.slice(0));
                cached = decoded.duration;
                audioDurationCache.set(aKey, cached);
              } catch {
                cached = 0;
              }
            }
          }
          decodedSum += cached || 0;
        }
        if (decodedSum > smilTotalSec) {
          smilTotalSec = decodedSum;
        }
      }

      if (smilId) {
        smilDurations.set(smilId, smilTotalSec > 0 ? smilTotalSec : 1);
      }
    }

    if (updatedSmilAudioRefs > 0) {
      changes.push(`Oppdaterte ${updatedSmilAudioRefs} lydreferanser i Media Overlay (.smil)`);
    }

    // 4. Link missing XHTML media-overlay attributes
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

    // 5. Add missing media:duration & media:active-class metadata
    const metadataEl = findElementsByLocalName(opfDoc, 'metadata')[0];
    if (metadataEl) {
      const opfNs = packageEl.namespaceURI || 'http://www.idpf.org/2007/opf';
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
          const metaEl = opfDoc.createElementNS(opfNs, 'meta');
          metaEl.setAttribute('property', 'media:duration');
          metaEl.setAttribute('refines', refineTarget);
          metaEl.textContent = formatSmilDuration(dur);
          metadataEl.appendChild(metaEl);
          addedDurations += 1;
        }
      }

      if (!hasTotalDuration && smilDurations.size > 0) {
        const totalMeta = opfDoc.createElementNS(opfNs, 'meta');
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
        const activeMeta = opfDoc.createElementNS(opfNs, 'meta');
        activeMeta.setAttribute('property', 'media:active-class');
        activeMeta.textContent = '-epub-media-overlay-active';
        metadataEl.appendChild(activeMeta);
      }
    }

    zip.file(opfKey, serializer.serializeToString(opfDoc));

    // 6. Rebuild fresh ZIP with uncompressed mimetype first
    currentPhase = 'packaging';
    emitSnapshot(true);
    onProgress?.('Pakker ny Apple Books-kompatibel EPUB3-fil...');
    const outZip = new JSZip();
    outZip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    for (const [key, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      if (key.toLowerCase() === 'mimetype') continue;
      const content = await entry.async('uint8array');
      outZip.file(key, content);
    }
    changes.push('Pakket EPUB-arkivet på nytt med ukomprimert mimetype først');

    const outputBlob = await outZip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const convertedFile = new File([outputBlob], buildAppleConvertedFileName(file.name), {
      type: 'application/epub+zip',
    });

    try {
      performance.mark('epub-conversion-end');
      performance.measure('epub-conversion-total', 'epub-conversion-start', 'epub-conversion-end');
      performance.clearMarks('epub-conversion-start');
      performance.clearMarks('epub-conversion-end');
    } catch {
      // Ignore
    }

    currentPhase = 'done';
    emitSnapshot(false);

    return {
      convertedFile,
      changes,
      transcodedTracks,
      workerCount: pool ? pool.size : workerCount,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } finally {
    if (perfInterval !== null) {
      window.clearInterval(perfInterval);
    }
    pool?.terminate();
    await audioCtx.close().catch(() => {});
  }
}
