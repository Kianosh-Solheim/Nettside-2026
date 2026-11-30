import { Mp3Encoder } from '@breezystack/lamejs';

export interface Mp3WorkerRequest {
  jobId: number;
  channels: number;
  sampleRate: number;
  kbps: number;
  leftPcm: Float32Array;
  rightPcm?: Float32Array;
  skipFlush?: boolean;
  skipFirstFrame?: boolean;
}

export interface Mp3WorkerResponse {
  jobId: number;
  mp3Buffer?: ArrayBuffer;
  encodeDurationMs?: number;
  error?: string;
}

const MPEG1_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG1_SAMPLE_RATES = [44100, 48000, 32000, 0];

function getFirstMp3FrameLength(buf: Uint8Array, fallbackKbps: number, fallbackSampleRate: number): number {
  if (buf.length < 4 || buf[0] !== 0xff || (buf[1] & 0xe0) !== 0xe0) {
    return 0;
  }
  const brIdx = (buf[2] >> 4) & 0x0f;
  const srIdx = (buf[2] >> 2) & 0x03;
  const padding = (buf[2] >> 1) & 0x01;
  const kbps = MPEG1_BITRATES[brIdx] || fallbackKbps;
  const sr = MPEG1_SAMPLE_RATES[srIdx] || fallbackSampleRate;
  if (!kbps || !sr) return 0;
  return Math.floor((144 * kbps * 1000) / sr) + padding;
}

function floatToInt16(src: Float32Array, start: number, count: number, dst: Int16Array) {
  for (let i = 0; i < count; i++) {
    let s = src[start + i];
    if (s > 1) s = 1;
    else if (s < -1) s = -1;
    dst[i] = s < 0 ? (s * 0x8000) | 0 : (s * 0x7fff) | 0;
  }
}

self.onmessage = (event: MessageEvent<Mp3WorkerRequest>) => {
  const jobStartedAt = self.performance.now();
  const {
    jobId,
    channels,
    sampleRate,
    kbps,
    leftPcm,
    rightPcm,
    skipFlush = false,
    skipFirstFrame = false,
  } = event.data;

  try {
    const ch = channels >= 2 && rightPcm ? 2 : 1;
    const targetKbps = kbps || 128;
    const encoder = new Mp3Encoder(ch, sampleRate, targetKbps);
    const blockSize = 1152 * 64;
    const leftInt16 = new Int16Array(blockSize);
    const rightInt16 = ch === 2 ? new Int16Array(blockSize) : null;

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    for (let offset = 0; offset < leftPcm.length; offset += blockSize) {
      const count = Math.min(blockSize, leftPcm.length - offset);
      const leftSlice = count === blockSize ? leftInt16 : leftInt16.subarray(0, count);
      floatToInt16(leftPcm, offset, count, leftSlice);

      let encoded: Int8Array | Uint8Array;
      if (ch === 2 && rightPcm && rightInt16) {
        const rightSlice = count === blockSize ? rightInt16 : rightInt16.subarray(0, count);
        floatToInt16(rightPcm, offset, count, rightSlice);
        encoded = encoder.encodeBuffer(leftSlice, rightSlice);
      } else {
        encoded = encoder.encodeBuffer(leftSlice);
      }

      if (encoded.length > 0) {
        const u8 = new Uint8Array(encoded.buffer, encoded.byteOffset, encoded.byteLength).slice();
        chunks.push(u8);
        totalBytes += u8.length;
      }
    }

    if (!skipFlush) {
      const tail = encoder.flush();
      if (tail.length > 0) {
        const u8 = new Uint8Array(tail.buffer, tail.byteOffset, tail.byteLength).slice();
        chunks.push(u8);
        totalBytes += u8.length;
      }
    }

    let output = new Uint8Array(totalBytes);
    let pos = 0;
    for (const chunk of chunks) {
      output.set(chunk, pos);
      pos += chunk.length;
    }

    if (skipFirstFrame && output.length > 4) {
      const firstFrameLen = getFirstMp3FrameLength(output, targetKbps, sampleRate);
      if (firstFrameLen > 0 && firstFrameLen <= output.length) {
        output = output.slice(firstFrameLen);
      }
    }

    const encodeDurationMs = Math.round((self.performance.now() - jobStartedAt) * 100) / 100;
    const msg: Mp3WorkerResponse = {
      jobId,
      mp3Buffer: output.buffer,
      encodeDurationMs,
    };
    self.postMessage(msg, { transfer: [output.buffer] });
  } catch (err: any) {
    const msg: Mp3WorkerResponse = {
      jobId,
      error: err?.message || 'Lokal MP3-koding feilet i Web Worker.',
    };
    self.postMessage(msg);
  }
};
