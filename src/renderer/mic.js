// Micrófono de Ares: captura, conversión a 16 kHz y dos formas de uso:
// - grabar/terminar (pulsar 🎤): devuelve todo lo grabado;
// - escucha continua ("Oye Ares"): el detector de voz entrega frase por frase.
import { downsample, createVad } from '../core/audio.js';

const RATE = 16000;
const FRAME = 480; // 30 ms

export function createMic({ onSegment, onLevel, onError, onEnded }) {
  let stream = null;
  let ctx = null;
  let node = null;
  let mode = null; // 'record' | 'listen'
  let recorded = [];
  let pending = new Float32Array(0);
  const vad = createVad({ sampleRate: RATE, silenceMs: 800, maxMs: 12_000 });

  async function open() {
    if (stream) return;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
    // Micrófono desconectado o cambiado en Windows: la pista termina sola.
    const opened = stream;
    for (const t of stream.getAudioTracks()) t.addEventListener('ended', () => { if (stream === opened) onEnded?.(); });
    ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => {
      const chunk = downsample(e.inputBuffer.getChannelData(0), ctx.sampleRate, RATE);
      let peak = 0;
      for (let i = 0; i < chunk.length; i++) peak = Math.max(peak, Math.abs(chunk[i]));
      onLevel?.(peak);
      if (mode === 'record') recorded.push(chunk);
      else if (mode === 'listen') feed(chunk);
    };
    source.connect(node);
    node.connect(ctx.destination); // necesario para que procese; la salida es silencio
  }

  function feed(chunk) {
    const all = new Float32Array(pending.length + chunk.length);
    all.set(pending);
    all.set(chunk, pending.length);
    let o = 0;
    for (; o + FRAME <= all.length; o += FRAME) {
      const seg = vad.push(all.subarray(o, o + FRAME).slice());
      if (seg) onSegment?.(seg);
    }
    pending = all.slice(o);
  }

  function close() {
    mode = null;
    try { node?.disconnect(); } catch { /* ya */ }
    for (const t of stream?.getTracks() ?? []) t.stop();
    ctx?.close().catch(() => {});
    stream = ctx = node = null;
    vad.reset();
    pending = new Float32Array(0);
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
    /** Empieza a grabar (pulsar para hablar). */
    startRecording: () => guard(async () => { await open(); recorded = []; mode = 'record'; }),
    /** Termina y devuelve el audio grabado (16 kHz). Si estaba escuchando, sigue escuchando. */
    stopRecording(keepListening = false) {
      const total = recorded.reduce((n, c) => n + c.length, 0);
      const out = new Float32Array(total);
      let o = 0;
      for (const c of recorded) { out.set(c, o); o += c.length; }
      recorded = [];
      if (keepListening) { mode = 'listen'; vad.reset(); } else close();
      return out;
    },
    startListening: () => guard(async () => { await open(); vad.reset(); mode = 'listen'; }),
    stopListening: close,
    get mode() { return mode; },
    /** ¿La pista de audio sigue viva? (false si se desconectó el micrófono) */
    get live() { return Boolean(stream?.getAudioTracks().some((t) => t.readyState === 'live')); },
    /** Nombre del micrófono en uso, o ''. */
    get label() { return stream?.getAudioTracks()[0]?.label ?? ''; },
  };
}
