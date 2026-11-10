import { describe, it, expect } from 'vitest';
import { downsample, rms, createVad } from '../src/core/audio.js';

const tone = (n, amp = 0.3) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(i / 3));
const quiet = (n) => new Float32Array(n).fill(0.001);
const RATE = 16000;
const FRAME = 480; // 30 ms

function feed(vad, chunks) {
  const segs = [];
  for (const [kind, ms] of chunks) {
    const frames = Math.round(ms / 30);
    for (let i = 0; i < frames; i++) {
      const s = vad.push(kind === 'voz' ? tone(FRAME) : quiet(FRAME));
      if (s) segs.push(s);
    }
  }
  return segs;
}

describe('audio: conversión', () => {
  it('AU-01 downsample 48 kHz → 16 kHz conserva duración y nivel', () => {
    const out = downsample(new Float32Array(48000).fill(0.5), 48000, 16000);
    expect(out).toBeInstanceOf(Float32Array);
    expect(out.length).toBe(16000);
    expect(out[100]).toBeCloseTo(0.5, 5);
  });

  it('AU-02 downsample con la misma frecuencia devuelve una copia; frecuencias inválidas lanzan', () => {
    const a = Float32Array.from([0.1, 0.2]);
    const b = downsample(a, 16000, 16000);
    expect(Array.from(b)).toEqual(Array.from(a));
    expect(b).not.toBe(a);
    expect(() => downsample(a, 8000, 16000)).toThrow();
    expect(() => downsample(a, 0, 16000)).toThrow();
  });

  it('AU-03 rms de silencio es 0 y de una señal constante es su amplitud', () => {
    expect(rms(new Float32Array(10))).toBe(0);
    expect(rms(new Float32Array(10).fill(0.5))).toBeCloseTo(0.5, 6);
    expect(rms(new Float32Array(0))).toBe(0);
  });
});

describe('audio: detector de voz (VAD)', () => {
  const opts = { sampleRate: RATE, minSpeechMs: 240, silenceMs: 600, maxMs: 4000, preRollMs: 300 };

  it('AU-04 una frase entre silencios produce un segmento con pre-roll y cola', () => {
    const segs = feed(createVad(opts), [['sil', 600], ['voz', 900], ['sil', 900]]);
    expect(segs).toHaveLength(1);
    const secs = segs[0].length / RATE;
    expect(secs).toBeGreaterThan(0.9 + 0.25);
    expect(secs).toBeLessThan(0.9 + 0.3 + 0.7);
  });

  it('AU-05 un golpe corto no produce segmento', () => {
    expect(feed(createVad(opts), [['sil', 600], ['voz', 90], ['sil', 1200]])).toHaveLength(0);
  });

  it('AU-06 hablar sin pausa corta el segmento en maxMs', () => {
    const segs = feed(createVad(opts), [['sil', 300], ['voz', 9000]]);
    expect(segs.length).toBeGreaterThanOrEqual(2);
    for (const s of segs) expect(s.length / RATE).toBeLessThanOrEqual(4 + 0.35);
  });

  it('AU-07 dos frases separadas dan dos segmentos', () => {
    const segs = feed(createVad(opts), [['sil', 600], ['voz', 600], ['sil', 900], ['voz', 600], ['sil', 900]]);
    expect(segs).toHaveLength(2);
  });

  it('AU-08 se adapta a un ruido de fondo constante (no lo toma como voz)', () => {
    const vad = createVad(opts);
    const segs = [];
    for (let i = 0; i < 200; i++) { const s = vad.push(tone(FRAME, 0.02)); if (s) segs.push(s); }
    expect(segs).toHaveLength(0);
    for (let i = 0; i < 30; i++) { const s = vad.push(tone(FRAME, 0.3)); if (s) segs.push(s); }
    for (let i = 0; i < 30; i++) { const s = vad.push(tone(FRAME, 0.02)); if (s) segs.push(s); }
    expect(segs).toHaveLength(1);
  });

  it('AU-09 reset descarta lo acumulado; speaking indica si hay voz en curso', () => {
    const vad = createVad(opts);
    feed(vad, [['sil', 300], ['voz', 600]]);
    expect(vad.speaking).toBe(true);
    vad.reset();
    expect(vad.speaking).toBe(false);
    expect(feed(vad, [['sil', 900]])).toHaveLength(0);
  });
});
