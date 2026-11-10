import { describe, it, expect, vi } from 'vitest';
import { createSpeechQueue } from '../src/core/speech-queue.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

// Reproductor falso: cada play queda "sonando" hasta que la prueba lo termina.
function fakePlayer() {
  const plays = [];
  const play = vi.fn((audio) => new Promise((resolve) => plays.push({ audio, resolve })));
  return { plays, play, finish: async (i = 0) => { plays[i].resolve(); await tick(); await tick(); } };
}

describe('speech-queue: cola de voz interrumpible (CA13)', () => {
  it('SQ-01 reproduce las frases en orden', async () => {
    const p = fakePlayer();
    const q = createSpeechQueue({ synthesize: async (t) => `wav:${t}`, play: p.play });
    q.enqueue('Uno.');
    q.enqueue('Dos.');
    await tick(); await tick();
    expect(p.plays.map((x) => x.audio)).toEqual(['wav:Uno.']);
    await p.finish(0);
    expect(p.plays.map((x) => x.audio)).toEqual(['wav:Uno.', 'wav:Dos.']);
  });

  it('SQ-02 sintetiza la siguiente mientras suena la actual (sin silencios)', async () => {
    const p = fakePlayer();
    const synthesize = vi.fn(async (t) => t);
    const q = createSpeechQueue({ synthesize, play: p.play });
    q.enqueue('Uno.'); q.enqueue('Dos.'); q.enqueue('Tres.');
    await tick(); await tick();
    expect(synthesize).toHaveBeenCalledWith('Dos.');
    expect(synthesize).not.toHaveBeenCalledWith('Tres.');
  });

  it('SQ-03 stop corta lo que suena y descarta lo pendiente', async () => {
    const p = fakePlayer();
    const stopAudio = vi.fn();
    const q = createSpeechQueue({ synthesize: async (t) => t, play: p.play, stopAudio });
    q.enqueue('Uno.'); q.enqueue('Dos.');
    await tick(); await tick();
    q.stop();
    expect(stopAudio).toHaveBeenCalled();
    await p.finish(0);
    expect(p.plays).toHaveLength(1);
    expect(q.speaking).toBe(false);
  });

  it('SQ-04 una síntesis que termina después de stop no se reproduce', async () => {
    let release;
    const p = fakePlayer();
    const q = createSpeechQueue({ synthesize: () => new Promise((r) => { release = r; }), play: p.play });
    q.enqueue('Uno.');
    await tick();
    q.stop();
    release('tarde');
    await tick(); await tick();
    expect(p.plays).toHaveLength(0);
  });

  it('SQ-05 un error de síntesis se informa y la cola sigue con la siguiente', async () => {
    const p = fakePlayer();
    const onError = vi.fn();
    const q = createSpeechQueue({
      synthesize: async (t) => { if (t === 'Mala.') throw new Error('piper caído'); return t; },
      play: p.play, onError,
    });
    q.enqueue('Mala.'); q.enqueue('Buena.');
    await tick(); await tick(); await tick();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'piper caído' }));
    expect(p.plays.map((x) => x.audio)).toEqual(['Buena.']);
  });

  it('SQ-06 avisa cuando empieza y cuando termina de hablar', async () => {
    const p = fakePlayer();
    const onSpeaking = vi.fn();
    const q = createSpeechQueue({ synthesize: async (t) => t, play: p.play, onSpeaking });
    q.enqueue('Uno.');
    await tick(); await tick();
    expect(onSpeaking).toHaveBeenLastCalledWith(true);
    expect(q.speaking).toBe(true);
    await p.finish(0);
    expect(onSpeaking).toHaveBeenLastCalledWith(false);
    expect(q.speaking).toBe(false);
  });

  it('SQ-07 un audio nulo (nada que decir) se salta sin reproducir', async () => {
    const p = fakePlayer();
    const q = createSpeechQueue({ synthesize: async (t) => (t === 'x' ? null : t), play: p.play });
    q.enqueue('x'); q.enqueue('Sí.');
    await tick(); await tick(); await tick();
    expect(p.plays.map((x) => x.audio)).toEqual(['Sí.']);
  });

  it('SQ-08 se puede volver a usar después de stop', async () => {
    const p = fakePlayer();
    const q = createSpeechQueue({ synthesize: async (t) => t, play: p.play });
    q.enqueue('Uno.');
    await tick(); await tick();
    q.stop();
    q.enqueue('Otra.');
    await tick(); await tick();
    expect(p.plays.map((x) => x.audio)).toEqual(['Uno.', 'Otra.']);
  });
});
