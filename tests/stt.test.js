import { describe, it, expect, vi } from 'vitest';
import { createStt } from '../src/main/stt.js';

const secs = (s) => new Float32Array(Math.round(s * 16000)).fill(0.1);

function fakeLoader(result = { text: ' Hola, Señor. ' }, { fail = 0, delay = 0 } = {}) {
  let failures = fail;
  const calls = [];
  const pipe = vi.fn(async (audio, opts) => {
    calls.push({ audio, opts });
    if (delay) await new Promise((r) => setTimeout(r, delay));
    return typeof result === 'function' ? result(audio) : result;
  });
  const loadPipeline = vi.fn(async () => {
    if (failures > 0) { failures -= 1; throw new Error('sin modelo'); }
    return pipe;
  });
  return { loadPipeline, pipe, calls };
}

describe('stt (Whisper local)', () => {
  it('SP-01 transcribe en español y devuelve el texto recortado', async () => {
    const { loadPipeline, calls } = fakeLoader();
    const stt = createStt({ loadPipeline });
    expect(await stt.transcribe(secs(1))).toBe('Hola, Señor.');
    expect(calls[0].opts).toMatchObject({ language: 'spanish', task: 'transcribe' });
  });

  it('SP-02 carga el modelo una sola vez, aunque lleguen pedidos juntos', async () => {
    const { loadPipeline } = fakeLoader();
    const stt = createStt({ loadPipeline });
    await Promise.all([stt.transcribe(secs(1)), stt.transcribe(secs(1))]);
    await stt.transcribe(secs(1));
    expect(loadPipeline).toHaveBeenCalledTimes(1);
  });

  it('SP-03 procesa de a un pedido por vez (en orden)', async () => {
    let active = 0; let maxActive = 0;
    const order = [];
    const { loadPipeline } = fakeLoader(async (audio) => {
      active += 1; maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 10));
      active -= 1; order.push(audio.length);
      return { text: String(audio.length) };
    });
    const stt = createStt({ loadPipeline });
    await Promise.all([stt.transcribe(secs(1)), stt.transcribe(secs(2))]);
    expect(maxActive).toBe(1);
    expect(order).toEqual([16000, 32000]);
  });

  it('SP-04 rechaza lo que no es audio y no transcribe audios demasiado cortos', async () => {
    const { loadPipeline, pipe } = fakeLoader();
    const stt = createStt({ loadPipeline });
    await expect(stt.transcribe([1, 2, 3])).rejects.toThrow(/audio/);
    await expect(stt.transcribe('hola')).rejects.toThrow(/audio/);
    expect(await stt.transcribe(secs(0.1))).toBe('');
    expect(pipe).not.toHaveBeenCalled();
  });

  it('SP-05 recorta audios más largos que el máximo', async () => {
    const { loadPipeline, calls } = fakeLoader();
    const stt = createStt({ loadPipeline, maxSeconds: 30 });
    await stt.transcribe(secs(45));
    expect(calls[0].audio.length).toBe(30 * 16000);
  });

  it('SP-06 si el modelo no carga, informa el error y reintenta en el siguiente pedido', async () => {
    const { loadPipeline } = fakeLoader({ text: 'ok' }, { fail: 1 });
    const stt = createStt({ loadPipeline });
    await expect(stt.transcribe(secs(1))).rejects.toThrow(/sin modelo/);
    expect(await stt.transcribe(secs(1))).toBe('ok');
    expect(loadPipeline).toHaveBeenCalledTimes(2);
  });

  it('SP-07 acepta respuestas en forma de lista o sin texto', async () => {
    const s1 = createStt(fakeLoader([{ text: ' uno ' }]));
    expect(await s1.transcribe(secs(1))).toBe('uno');
    const s2 = createStt(fakeLoader({}));
    expect(await s2.transcribe(secs(1))).toBe('');
  });

  it('SP-08 warmup carga el modelo por adelantado y ready lo indica', async () => {
    const { loadPipeline } = fakeLoader();
    const stt = createStt({ loadPipeline });
    expect(stt.ready).toBe(false);
    await stt.warmup();
    expect(stt.ready).toBe(true);
    expect(loadPipeline).toHaveBeenCalledTimes(1);
  });
});
