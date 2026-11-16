import { describe, it, expect, vi } from 'vitest';
import { createListener } from '../src/main/listener.js';

const audio = (s = 1) => new Float32Array(Math.round(s * 16000)).fill(0.1);

function setup({ vosk = '', whisper = '' } = {}) {
  const kws = { recognize: vi.fn(async () => vosk) };
  const stt = { transcribe: vi.fn(async () => whisper) };
  const listener = createListener({ kws, stt, getListen: () => ({ mode: 'wake', wakeWords: ['oye ares', 'ares'] }) });
  return { listener, kws, stt };
}

describe('listener (Vosk detecta, Whisper transcribe)', () => {
  // Cambio de requisito (2026-11-06, micrófono real): Vosk descarta lo que no conoce y convierte
  // frases largas en órdenes; "Confirmo" aprueba acciones, así que Whisper debe confirmar la orden.
  it('LI-01 una orden de Vosk vale solo si Whisper oye esa misma orden, sola', async () => {
    const { listener, stt } = setup({ vosk: 'confirmo', whisper: 'Confirmó.' });
    expect(await listener.hear(audio())).toEqual({ type: 'command', command: 'confirm' });
    expect(stt.transcribe).toHaveBeenCalledTimes(1);
    expect(await setup({ vosk: 'pausa', whisper: 'Ares, pausa.' }).listener.hear(audio())).toEqual({ type: 'command', command: 'pause' });
  });

  it('LI-09 ATAQUE real: "Con fin." no aprueba aunque Vosk oiga "confirmo"', async () => {
    expect(await setup({ vosk: 'confirmo', whisper: 'Con fin.' }).listener.hear(audio())).toEqual({ type: 'none' });
  });

  it('LI-10 ATAQUE real: diálogo ajeno largo no se vuelve "seguí"', async () => {
    const whisper = 'Y si hay más hojas de té sería bueno que también las trajera. Maestro del premio, vaya al grano.';
    expect(await setup({ vosk: 'seguí', whisper }).listener.hear(audio(12))).toEqual({ type: 'none' });
    expect(await setup({ vosk: 'continúa', whisper: 'macoto, dejad las formalidades.' }).listener.hear(audio())).toEqual({ type: 'none' });
  });

  it('LI-11 "Confirmo" pegado a otra frase no aprueba (la orden debe ir sola)', async () => {
    expect(await setup({ vosk: 'confirmo', whisper: 'Confirmo, revisa el proyecto.' }).listener.hear(audio(3))).toEqual({ type: 'none' });
  });

  // Grabación real 2026-11-06: "Ares." solo (1,6 s) → Whisper "Adios.". Una activación corta
  // y sola se acepta con Vosk; lo largo o con más palabras sigue necesitando a Whisper.
  it('LI-13 "Ares" solo y corto vale aunque Whisper lo escriba mal', async () => {
    expect(await setup({ vosk: 'ares', whisper: 'Adios.' }).listener.hear(audio(1.6))).toEqual({ type: 'wake' });
    expect(await setup({ vosk: 'oye ares', whisper: 'Oye, Arez' }).listener.hear(audio(2))).toEqual({ type: 'wake' });
  });

  it('LI-14 ATAQUE: lo corto con más palabras, largo o que sea una orden no despierta a Ares', async () => {
    expect(await setup({ vosk: 'oye ares', whisper: '¿Qué hora es?' }).listener.hear(audio(2))).toEqual({ type: 'none' });
    expect(await setup({ vosk: 'ares', whisper: 'Adios.' }).listener.hear(audio(2.5))).toEqual({ type: 'none' });
    expect(await setup({ vosk: 'ares', whisper: 'Pausa.' }).listener.hear(audio(1))).toEqual({ type: 'none' });
    expect(await setup({ vosk: 'ares', whisper: '' }).listener.hear(audio(1))).toEqual({ type: 'none' });
    expect(await setup({ vosk: 'oye ares', whisper: 'El joven amo no esté ambilado. Entonces... Tomó el...' }).listener.hear(audio(12))).toEqual({ type: 'none' });
  });

  it('LI-12 la activación vale solo si Whisper también la oye al comienzo', async () => {
    expect(await setup({ vosk: 'ares', whisper: 'Makoto, dejad las formalidades.' }).listener.hear(audio())).toEqual({ type: 'none' });
    expect(await setup({ vosk: 'oye ares', whisper: 'Oseares, abrí la calculadora.' }).listener.hear(audio()))
      .toEqual({ type: 'prompt', text: 'abrí la calculadora.' });
    expect(await setup({ vosk: 'ares', whisper: 'Ares, abrir a calculadora.' }).listener.hear(audio()))
      .toEqual({ type: 'prompt', text: 'abrir a calculadora.' });
  });

  it('LI-15 nombrado al final o en una frase corta: Whisper lo confirma y llega el pedido', async () => {
    expect(await setup({ vosk: '[unk] ares', whisper: 'Abrí la calculadora, Ares.' }).listener.hear(audio(2)))
      .toEqual({ type: 'prompt', text: 'Abrí la calculadora' });
    expect(await setup({ vosk: '[unk] ares [unk]', whisper: '¿Qué opina Ares del clima?' }).listener.hear(audio(2)))
      .toEqual({ type: 'prompt', text: '¿Qué opina Ares del clima?' });
    expect(await setup({ vosk: '[unk] ares', whisper: 'Hola, Ares.' }).listener.hear(audio(1.5))).toEqual({ type: 'wake' });
  });

  it('LI-16 ATAQUE: Ares nombrado en una frase larga (TV, charla ajena) no despierta', async () => {
    const whisper = 'y entonces el dios Ares bajó del Olimpo con su lanza y su escudo dorado';
    expect(await setup({ vosk: '[unk] ares [unk]', whisper }).listener.hear(audio(6))).toEqual({ type: 'none' });
  });

  it('LI-02 activación + pedido: Whisper transcribe y se quita la activación', async () => {
    const { listener, stt } = setup({ vosk: 'oye ares', whisper: 'O de ares, abrí la calculadora.' });
    expect(await listener.hear(audio())).toEqual({ type: 'prompt', text: 'abrí la calculadora.' });
    expect(stt.transcribe).toHaveBeenCalledTimes(1);
  });

  it('LI-03 activación sola: queda esperando el pedido', async () => {
    const { listener } = setup({ vosk: 'ares', whisper: 'Ares.' });
    expect(await listener.hear(audio())).toEqual({ type: 'wake' });
  });

  it('LI-04 sin activación ni orden: no se transcribe nada (privacidad y CPU)', async () => {
    // Antes con 'seguí ares'; desde 2026-11-16 eso es «seguí, Ares» (orden que Whisper confirma, LI-17).
    for (const vosk of ['[unk] [unk]', '', 'pares [unk]']) {
      const { listener, stt } = setup({ vosk, whisper: 'x' });
      expect(await listener.hear(audio()), vosk).toEqual({ type: 'none' });
      expect(stt.transcribe, vosk).not.toHaveBeenCalled();
    }
  });

  it('LI-17 «seguí, Ares» es orden solo si Whisper la confirma', async () => {
    expect(await setup({ vosk: 'seguí ares', whisper: 'Seguí, Ares.' }).listener.hear(audio())).toEqual({ type: 'command', command: 'resume' });
    expect(await setup({ vosk: 'seguí ares', whisper: 'Ese día, Ares.' }).listener.hear(audio())).toEqual({ type: 'none' });
  });

  it('LI-05 en seguimiento (tras "Ares"), la frase entera es el pedido', async () => {
    const { listener, kws } = setup({ whisper: 'Revisá el proyecto' });
    expect(await listener.hear(audio(), { followUp: true })).toEqual({ type: 'prompt', text: 'Revisá el proyecto' });
    expect(kws.recognize).not.toHaveBeenCalled();
  });

  it('LI-06 el seguimiento ignora ruido o alucinaciones', async () => {
    const { listener } = setup({ whisper: 'Gracias por ver el video.' });
    expect(await listener.hear(audio(), { followUp: true })).toEqual({ type: 'none' });
  });

  it('LI-07 transcribe (pulsar para hablar) devuelve el texto o vacío si es ruido', async () => {
    expect(await setup({ whisper: 'Hola Ares' }).listener.transcribe(audio())).toBe('Hola Ares');
    expect(await setup({ whisper: '[Música]' }).listener.transcribe(audio())).toBe('');
  });

  it('LI-08 rechaza audio inválido o demasiado largo', async () => {
    const { listener, kws } = setup({ vosk: 'pausa' });
    await expect(listener.hear([1, 2])).rejects.toThrow(/audio/);
    await expect(listener.hear(audio(31))).rejects.toThrow(/largo/);
    await expect(listener.transcribe('x')).rejects.toThrow(/audio/);
    expect(kws.recognize).not.toHaveBeenCalled();
  });
});
