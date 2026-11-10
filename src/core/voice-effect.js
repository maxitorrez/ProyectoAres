// Acabado "asistente de IA" (muestra 5, elegida por el Señor el 2026-11-06): voz más grave
// por remuestreo (Piper habla más rápido para compensar), eco metálico corto (12 ms),
// una reflexión de sala (75 ms) y un leve realce de graves. Entrada y salida: PCM 16 bits mono.

export function assistantEffect(pcm, sampleRate, { pitch = 0.9 } = {}) {
  const n0 = Math.floor((pcm?.length ?? 0) / 2);
  if (!n0) return Buffer.alloc(0);
  const p = typeof pitch === 'number' && Number.isFinite(pitch) ? Math.min(1.5, Math.max(0.5, pitch)) : 1;
  const f = new Float32Array(n0);
  for (let i = 0; i < n0; i++) f[i] = pcm.readInt16LE(i * 2) / 32768;

  const n = Math.floor(n0 / p);
  const low = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * p;
    const k = Math.floor(x);
    const t = x - k;
    low[i] = (f[k] ?? 0) * (1 - t) + (f[k + 1] ?? 0) * t;
  }

  const d1 = Math.round(sampleRate * 0.012);
  const d2 = Math.round(sampleRate * 0.075);
  const out = new Float32Array(n + d2 * 3);
  let lp = 0;
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const dry = i < n ? low[i] : 0;
    lp += 0.08 * (dry - lp);
    const v = dry * 0.85 + lp * 0.35 + (i >= d1 && i - d1 < n ? low[i - d1] : 0) * 0.28 + (i >= d2 ? out[i - d2] : 0) * 0.22;
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }

  const k = peak > 0 ? 0.9 / peak : 0;
  const b = Buffer.alloc(out.length * 2);
  for (let i = 0; i < out.length; i++) b.writeInt16LE(Math.round(out[i] * k * 32767), i * 2);
  return b;
}
