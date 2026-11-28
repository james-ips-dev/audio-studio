/**
 * src/instruments/sample-groovebox/audio/micRecorder.ts
 *
 * Cross-browser (Desktop & Mobile iOS/Android) Microphone Sample Recorder.
 * - Uses `getUserMedia` + `MediaRecorder` + `AnalyserNode` (no destination connection -> zero feedback).
 * - Decodes captured audio to an `AudioBuffer` and auto-trims leading/trailing silence.
 */

export interface ActiveMicSession {
  getLevel: () => number;
  getElapsedSec: () => number;
  stop: () => Promise<AudioBuffer>;
  cancel: () => void;
}

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return undefined;
}

function trimSilenceFromBuffer(
  ctx: BaseAudioContext,
  buf: AudioBuffer,
  threshold: number = 0.008
): AudioBuffer {
  const chCount = buf.numberOfChannels;
  const len = buf.length;
  if (len === 0) return buf;

  let firstIdx = len;
  let lastIdx = 0;

  for (let c = 0; c < chCount; c++) {
    const data = buf.getChannelData(c);
    for (let i = 0; i < len; i++) {
      if (Math.abs(data[i]) > threshold) {
        if (i < firstIdx) firstIdx = i;
        if (i > lastIdx) lastIdx = i;
      }
    }
  }

  // If completely silent, keep up to 0.5s or original
  if (firstIdx >= lastIdx) {
    return buf;
  }

  const padSamples = Math.floor(buf.sampleRate * 0.01); // 10ms safety pad
  const start = Math.max(0, firstIdx - padSamples);
  const end = Math.min(len, lastIdx + padSamples + 1);
  const trimmedLen = Math.max(1, end - start);

  const out = ctx.createBuffer(chCount, trimmedLen, buf.sampleRate);
  for (let c = 0; c < chCount; c++) {
    const src = buf.getChannelData(c);
    out.getChannelData(c).set(src.subarray(start, end));
  }
  return out;
}

export async function startMicRecording(
  audioCtx: AudioContext
): Promise<ActiveMicSession> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new Error(
      'Microphone recording requires HTTPS (or localhost) and a browser with getUserMedia support.'
    );
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
  } catch {
    // Fallback for mobile browsers that reject raw audio constraint flags
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  }

  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.3;
  source.connect(analyser);

  const meterBuf = new Float32Array(analyser.fftSize);
  const mimeType = pickSupportedMimeType();
  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  const startedAt = performance.now();
  recorder.start(100);

  const cleanupMedia = () => {
    try {
      source.disconnect();
    } catch {
      // ignore
    }
    for (const track of stream.getTracks()) {
      track.stop();
    }
  };

  return {
    getLevel: () => {
      analyser.getFloatTimeDomainData(meterBuf);
      let peak = 0;
      for (let i = 0; i < meterBuf.length; i++) {
        const v = Math.abs(meterBuf[i]);
        if (v > peak) peak = v;
      }
      return Math.min(1, peak * 1.6);
    },
    getElapsedSec: () => (performance.now() - startedAt) / 1000,
    cancel: () => {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore
      }
      cleanupMedia();
    },
    stop: () =>
      new Promise<AudioBuffer>((resolve, reject) => {
        if (recorder.state === 'inactive') {
          cleanupMedia();
          reject(new Error('Recorder already stopped.'));
          return;
        }
        recorder.onstop = () => {
          cleanupMedia();
          void (async () => {
            try {
              const blob = new Blob(chunks, {
                type: recorder.mimeType || 'audio/webm',
              });
              const arrayBuf = await blob.arrayBuffer();
              const decoded = await audioCtx.decodeAudioData(arrayBuf);
              resolve(trimSilenceFromBuffer(audioCtx, decoded));
            } catch (err) {
              reject(err);
            }
          })();
        };
        recorder.onerror = () => {
          cleanupMedia();
          reject(new Error('Microphone recording failed.'));
        };
        recorder.stop();
      }),
  };
}
