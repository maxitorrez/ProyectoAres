// Micrófono de Ares: captura, conversión a 16 kHz y dos formas de uso:
// - grabar/terminar (pulsar 🎤): el micrófono predeterminado, devuelve todo lo grabado;
// - escucha continua ("Oye Ares"): TODOS los micrófonos a la vez (2026-11-16), cada uno con su
//   detector de voz; si dos captan la misma frase, se atiende una vez (la más fuerte).
import { downsample, createVad } from '../core/audio.js';
import { createSegmentMerger } from '../core/mic-devices.js';

const RATE = 16000;
const FRAME = 480; // 30 ms
const AUDIO = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };

// Una captura de un dispositivo: entrega trozos a 16 kHz.
async function openCapture(deviceId, { onChunk, onEnded }) {
  const audio = deviceId && deviceId !== 'default' ? { ...AUDIO, deviceId: { exact: deviceId } } : AUDIO;
  const stream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
  let closed = false;
  // Micrófono desconectado o cambiado en Windows: la pista termina sola.
  for (const t of stream.getAudioTracks()) t.addEventListener('ended', () => { if (!closed) onEnded?.(); });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  node.onaudioprocess = (e) => onChunk(downsample(e.inputBuffer.getChannelData(0), ctx.sampleRate, RATE));
  source.connect(node);
  node.connect(ctx.destination); // necesario para que procese; la salida es silencio
  return {
    deviceId,
    get live() { return stream.getAudioTracks().some((t) => t.readyState === 'live'); },
    get label() { return stream.getAudioTracks()[0]?.label ?? ''; },
    close() {
      closed = true;
      try { node.disconnect(); } catch { /* ya */ }
      for (const t of stream.getTracks()) t.stop();
      ctx.close().catch(() => {});
    },
  };
}

const peakOf = (chunk) => {
  let peak = 0;
  for (let i = 0; i < chunk.length; i++) peak = Math.max(peak, Math.abs(chunk[i]));
  return peak;
};

export function createMic({ onSegment, onLevel, onError, onEnded }) {
  let captures = [];
  let mode = null; // 'record' | 'listen'
  let recorded = [];
  const merger = createSegmentMerger({ onSegment: (seg) => onSegment?.(seg) });

  // Detector de voz propio para cada micrófono.
  function listenFeeder(deviceId) {
    const vad = createVad({ sampleRate: RATE, silenceMs: 800, maxMs: 12_000 });
    let pending = new Float32Array(0);
    return (chunk) => {
      if (mode !== 'listen') return;
      const all = new Float32Array(pending.length + chunk.length);
      all.set(pending);
      all.set(chunk, pending.length);
      let o = 0;
      for (; o + FRAME <= all.length; o += FRAME) {
        const seg = vad.push(all.subarray(o, o + FRAME).slice());
        if (seg) merger.push(seg, deviceId);
      }
      pending = all.slice(o);
    };
  }

  function close() {
    mode = null;
    for (const c of captures) c.close();
    captures = [];
    merger.reset();
    onLevel?.(0);
  }

  async function guard(fn) {
    try { await fn(); return true; } catch (err) {
      close();
      onError?.(err);
      return false;
    }
  }

  return {
    /** Empieza a grabar con el micrófono predeterminado (pulsar para hablar). */
    startRecording: () => guard(async () => {
      close();
      recorded = [];
      captures = [await openCapture('default', {
        onChunk: (chunk) => { onLevel?.(peakOf(chunk)); if (mode === 'record') recorded.push(chunk); },
        onEnded,
      })];
      mode = 'record';
    }),
    /** Termina y devuelve el audio grabado (16 kHz). */
    stopRecording() {
      const total = recorded.reduce((n, c) => n + c.length, 0);
      const out = new Float32Array(total);
      let o = 0;
      for (const c of recorded) { out.set(c, o); o += c.length; }
      recorded = [];
      close();
      return out;
    },
    /** Escucha todos los micrófonos indicados ([deviceId]); los que no abren se saltean. */
    startListening: (deviceIds = ['default']) => guard(async () => {
      close();
      const opened = [];
      let lastErr = null;
      for (const id of deviceIds) {
        try {
          opened.push(await openCapture(id, { onChunk: listenFeeder(id), onEnded }));
        } catch (err) { lastErr = err; }
      }
      if (!opened.length) throw lastErr ?? Object.assign(new Error('No hay micrófono.'), { name: 'NotFoundError' });
      captures = opened;
      mode = 'listen';
    }),
    stopListening: close,
    get mode() { return mode; },
    /** ¿Siguen vivas todas las pistas? (false si se desconectó alguno) */
    get live() { return captures.length > 0 && captures.every((c) => c.live); },
    /** Nombres de los micrófonos en uso. */
    get labels() { return captures.map((c) => c.label).filter(Boolean); },
    /** Ids de los micrófonos en uso. */
    get devices() { return captures.map((c) => c.deviceId); },
  };
}
