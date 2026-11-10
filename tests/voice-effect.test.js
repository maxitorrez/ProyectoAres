import { describe, it, expect } from 'vitest';
import { assistantEffect } from '../src/core/voice-effect.js';

const RATE = 22050;
const pcm = (samples) => {
  const b = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => b.writeInt16LE(Math.round(v * 32767), i * 2));
  return b;
};
const read = (b) => Array.from({ length: b.length / 2 }, (_, i) => b.readInt16LE(i * 2) / 32768);
const tone = (n, f = 220) => Array.from({ length: n }, (_, i) => 0.5 * Math.sin((2 * Math.PI * f * i) / RATE));

describe('voice-effect: acabado "asistente de IA" (muestra 5)', () => {
  it('VE-01 baja el tono alargando por 1/pitch y agrega la cola del eco', () => {
    const out = read(assistantEffect(pcm(tone(RATE)), RATE, { pitch: 0.9 }));
    expect(out.length).toBeGreaterThan(Math.floor(RATE / 0.9));
    expect(out.length).toBeLessThan(Math.floor(RATE / 0.9) + RATE * 0.3);
  });

  it('VE-02 normaliza: el pico queda en 0,9 sin saturar', () => {
    const out = read(assistantEffect(pcm(tone(RATE).map((v) => v * 1.9)), RATE, { pitch: 0.9 }));
    const peak = Math.max(...out.map(Math.abs));
    expect(peak).toBeGreaterThan(0.85);
    expect(peak).toBeLessThanOrEqual(0.91);
  });

  it('VE-03 silencio sigue siendo silencio (sin dividir por cero)', () => {
    const out = read(assistantEffect(pcm(new Array(1000).fill(0)), RATE, { pitch: 0.9 }));
    expect(out.every((v) => v === 0)).toBe(true);
  });

  it('VE-04 entradas vacías o inválidas no rompen', () => {
    expect(assistantEffect(Buffer.alloc(0), RATE, { pitch: 0.9 }).length).toBe(0);
    expect(() => assistantEffect(pcm(tone(100)), RATE, { pitch: 'x' })).not.toThrow();
    expect(() => assistantEffect(pcm(tone(100)), RATE, { pitch: 0 })).not.toThrow();
    expect(assistantEffect(pcm(tone(100)), RATE, { pitch: 0 }).length % 2).toBe(0);
  });
});
