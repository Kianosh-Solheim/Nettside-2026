import { Mp3Encoder } from '@breezystack/lamejs';

export interface Mp3WorkerRequest {
  jobId: number;
  channels: number;
  sampleRate: number;
  kbps: number;
  leftPcm: Float32Array;
  rightPcm?: Float32Array;
}

export interface Mp3WorkerResponse {
  jobId: number;
  mp3Buffer?: ArrayBuffer;
  error?: string;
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
  const { jobId, channels, sampleRate, kbps, leftPcm, rightPcm } = event.data;

  try {
    const ch = channels >= 2 && rightPcm ? 2 : 1;
    const encoder = new Mp3Encoder(ch, sampleRate, kbps || 128);
    const blockSize = 1152 * 64;
    const leftInt16 = new Int16Array(blockSize);
    const rightInt16 = ch === 2 ? new Int16Array(blockSize) : null;

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    for (let offset = 0; offset < leftPcm.length; offset += blockSize) {
      const count = Math.min(blockSize, leftPcm.length - offset);
      const leftSlice = count === blockSize ? leftInt16 : leftInt16.subarray(0, count);
      floatToInt16(leftPcm, offset, count, leftSlice);

      let encoded: Uint8Array;
      if (ch === 2 && rightPcm && rightInt16) {
        const rightSlice = count === blockSize ? rightInt16 : rightInt16.subarray(0, count);
        floatToInt16(rightPcm, offset, count, rightSlice);
        encoded = encoder.encodeBuffer(leftSlice, rightSlice);
      } else {
        encoded = encoder.encodeBuffer(leftSlice);
      }

      if (encoded.length > 0) {
        chunks.push(new Uint8Array(encoded));
        totalBytes += encoded.length;
      }
    }

    const tail = encoder.flush();
    if (tail.length > 0) {
      chunks.push(new Uint8Array(tail));
      totalBytes += tail.length;
    }

    const output = new Uint8Array(totalBytes);
    let pos = 0;
    for (const chunk of chunks) {
      output.set(chunk, pos);
      pos += chunk.length;
    }

    const msg: Mp3WorkerResponse = {
      jobId,
      mp3Buffer: output.buffer,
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
