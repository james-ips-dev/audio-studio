/**
 * src/instruments/audio-arranger/audio/micClipRecorder.ts
 *
 * Punch-in Microphone Audio Recorder for AUDIO ARRANGER.
 * Captures mono PCM audio from `navigator.mediaDevices.getUserMedia` with live
 * peak metering and deterministic MediaStream cleanup on stop/cancel/teardown.
 */

export interface ActiveArrangerMicSession {
  getLevel: () => number;
  getElapsedSec: () => number;
  stop: () => Promise<AudioBuffer | null>;
  cancel: () => void;
}

export async function startArrangerMicSession(): Promise<ActiveArrangerMicSession> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Microphone recording is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const recCtx = new AudioCtx();
  if (recCtx.state === 'suspended') {
    await recCtx.resume();
  }

  const source = recCtx.createMediaStreamSource(stream);
  const processor = recCtx.createScriptProcessor(2048, 1, 1);
  const silentGain = recCtx.createGain();
  silentGain.gain.value = 0;

  const chunks: Float32Array[] = [];
  let totalFrames = 0;
  let currentPeak = 0;
  let active = true;
  const startedAt = performance.now();

  processor.onaudioprocess = (e: AudioProcessingEvent) => {
    if (!active) return;
    const input = e.inputBuffer.getChannelData(0);
    const copy = new Float32Array(input.length);
    copy.set(input);
    chunks.push(copy);
    totalFrames += copy.length;

    let pk = 0;
    for (let i = 0; i < input.length; i += 4) {
      const a = Math.abs(input[i]);
      if (a > pk) pk = a;
    }
    currentPeak = Math.max(pk, currentPeak * 0.72);
  };

  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(recCtx.destination);

  const cleanup = async () => {
    active = false;
    try {
      processor.onaudioprocess = null;
      source.disconnect();
      processor.disconnect();
      silentGain.disconnect();
    } catch {
      // Ignore already disconnected nodes
    }
    for (const track of stream.getTracks()) {
      track.stop();
    }
    try {
      if (recCtx.state !== 'closed') {
        await recCtx.close();
      }
    } catch {
      // Ignore
    }
  };

  return {
    getLevel: () => Math.min(1, currentPeak),
    getElapsedSec: () => Math.max(0, (performance.now() - startedAt) / 1000),
    stop: async () => {
      const sampleRate = recCtx.sampleRate;
      await cleanup();
      if (totalFrames < Math.floor(sampleRate * 0.08)) {
        return null;
      }
      const buffer = new AudioBuffer({
        numberOfChannels: 1,
        length: totalFrames,
        sampleRate,
      });
      const out = buffer.getChannelData(0);
      let offset = 0;
      let globalPeak = 0;
      for (const ch of chunks) {
        out.set(ch, offset);
        for (let i = 0; i < ch.length; i++) {
          const a = Math.abs(ch[i]);
          if (a > globalPeak) globalPeak = a;
        }
        offset += ch.length;
      }

      // Gentle normalization if mic input was quiet
      if (globalPeak > 0.005 && globalPeak < 0.75) {
        const scale = Math.min(6, 0.88 / globalPeak);
        for (let i = 0; i < out.length; i++) {
          out[i] = Math.max(-1, Math.min(1, out[i] * scale));
        }
      }
      return buffer;
    },
    cancel: () => {
      void cleanup();
    },
  };
}
