import { describe, it, expect } from 'vitest';
import { parseUtterance, isNoise, normalizeListen, DEFAULT_LISTEN, routeKeywords, stripWake, kwsGrammar, hasWake, commandIn } from '../src/core/voice-commands.js';

describe('voice-commands: Vosk + Whisper', () => {
  const opts = { wakeWords: ['oye ares', 'ares'] };

  it('VO-12 routeKeywords: orden sola o con activación; activación al comienzo; lo demás nada', () => {
    expect(routeKeywords('pausa', opts)).toEqual({ type: 'command', command: 'pause' });
    expect(routeKeywords('oye ares confirmo', opts)).toEqual({ type: 'command', command: 'confirm' });
    expect(routeKeywords('oye ares', opts)).toEqual({ type: 'wake' });
    expect(routeKeywords('ares oye ares', opts)).toEqual({ type: 'wake' });
    expect(routeKeywords('seguí ares', opts)).toEqual({ type: 'none' }); // falso positivo real de Vosk
    expect(routeKeywords('', opts)).toEqual({ type: 'none' });
    expect(routeKeywords('[unk] pausa', opts)).toEqual({ type: 'none' });
  });

  it('VO-13 stripWake quita la activación aunque Whisper la escriba mal', () => {
    expect(stripWake('Ares, previsar el proyecto.', opts)).toBe('previsar el proyecto.');
    expect(stripWake('o leares abrir la calculadora.', opts)).toBe('abrir la calculadora.');
    expect(stripWake('O de ares abrir la calculadora', opts)).toBe('abrir la calculadora');
    expect(stripWake('Hey Ares, ¿qué hora es?', opts)).toBe('¿qué hora es?');
    expect(stripWake('Oye, Ares.', opts)).toBe('');
    expect(stripWake('abrir la calculadora', opts)).toBe('abrir la calculadora');
    expect(stripWake('Pares de medias', opts)).toBe('Pares de medias');
    expect(stripWake('Oseares, abrí la calculadora.', opts)).toBe('abrí la calculadora.'); // micrófono real
  });

  it('VO-15 hasWake: activación (exacta o mal escrita por Whisper) solo al comienzo', () => {
    for (const t of ['Ares.', 'Oye Ares, abrí', 'Oseares, abrí la calculadora.', 'O de ares abrir', 'Hey Ares']) expect(hasWake(t, opts), t).toBe(true);
    for (const t of ['Makoto, dejad las formalidades.', 'Pares de medias', 'Dijo Ares ayer', '', null]) expect(hasWake(t, opts), String(t)).toBe(false);
  });

  it('VO-16 commandIn: la orden debe ir sola (con o sin activación) para contar', () => {
    expect(commandIn('Confirmó.', opts)).toBe('confirm');
    expect(commandIn('Ares, pausa.', opts)).toBe('pause');
    expect(commandIn('Seguí', opts)).toBe('resume');
    for (const t of ['Con fin.', 'Confirmo, revisa el proyecto.', 'Y si hay más hojas de té', '', undefined]) expect(commandIn(t, opts), String(t)).toBeNull();
  });

  it('VO-14 kwsGrammar incluye activación, órdenes y [unk], sin repetidos', () => {
    const g = kwsGrammar(['oye ares', 'ares']);
    for (const w of ['oye ares', 'ares', 'pausa', 'seguí', 'terminar', 'confirmo', '[unk]']) expect(g).toContain(w);
    expect(new Set(g).size).toBe(g.length);
  });
});

const ww = { wakeWords: ['oye ares', 'ares'] };

describe('voice-commands: palabra de activación', () => {
  it('VO-01 "Ares, …" despierta y deja el pedido sin la palabra', () => {
    expect(parseUtterance('Ares, revisá el proyecto.', ww)).toEqual({ wake: true, command: null, prompt: 'revisá el proyecto.' });
  });

  it('VO-02 "Oye Ares" en sus variantes de puntuación y tildes', () => {
    expect(parseUtterance('Oye Ares abrí la calculadora', ww).prompt).toBe('abrí la calculadora');
    expect(parseUtterance('¡Oye, Arés!', ww)).toEqual({ wake: true, command: null, prompt: '' });
    expect(parseUtterance('  oye ares... ¿qué hora es?', ww).prompt).toBe('¿qué hora es?');
  });

  it('VO-03 la palabra en medio de la frase no despierta', () => {
    expect(parseUtterance('le dije a Ares que espere', ww).wake).toBe(false);
    expect(parseUtterance('Aresti vino ayer', ww).wake).toBe(false);
  });

  it('VO-04 palabras configurables', () => {
    expect(parseUtterance('Hola Ares, buen día', { wakeWords: ['hola ares'] })).toMatchObject({ wake: true, prompt: 'buen día' });
    expect(parseUtterance('Ares, buen día', { wakeWords: ['hola ares'] }).wake).toBe(false);
  });
});

describe('voice-commands: órdenes', () => {
  it('VO-05 pausa, seguí, terminar y confirmo solos se reconocen sin palabra de activación', () => {
    expect(parseUtterance('Pausa.', ww).command).toBe('pause');
    expect(parseUtterance('Seguí', ww).command).toBe('resume');
    expect(parseUtterance('sigue', ww).command).toBe('resume');
    expect(parseUtterance('continuá', ww).command).toBe('resume');
    expect(parseUtterance('Terminar.', ww).command).toBe('stop');
    expect(parseUtterance('terminá', ww).command).toBe('stop');
    expect(parseUtterance('Confirmo.', ww).command).toBe('confirm');
  });

  it('VO-06 con palabra de activación también: "Ares, pausa"', () => {
    expect(parseUtterance('Ares, pausa', ww)).toEqual({ wake: true, command: 'pause', prompt: '' });
    expect(parseUtterance('Oye Ares, confirmo', ww).command).toBe('confirm');
  });

  it('VO-07 una orden dentro de una frase más larga no se toma como orden', () => {
    expect(parseUtterance('la pausa del almuerzo fue larga', ww).command).toBeNull();
    expect(parseUtterance('Ares, confirmo que mañana llueve', ww)).toMatchObject({ command: null, prompt: 'confirmo que mañana llueve' });
  });

  it('VO-08 frases sin activación ni orden no hacen nada', () => {
    expect(parseUtterance('hola qué tal', ww)).toEqual({ wake: false, command: null, prompt: '' });
    expect(parseUtterance('', ww)).toEqual({ wake: false, command: null, prompt: '' });
    expect(parseUtterance(null, ww)).toEqual({ wake: false, command: null, prompt: '' });
  });
});

describe('voice-commands: ruido y alucinaciones de Whisper', () => {
  it('VO-09 detecta textos típicos de silencio', () => {
    for (const t of ['', '   ', '...', '[Música]', '(aplausos)', 'Gracias por ver el video.', 'Subtítulos realizados por la comunidad de Amara.org', '¡Suscríbete!']) {
      expect(isNoise(t), t).toBe(true);
    }
    expect(isNoise('Revisá el proyecto')).toBe(false);
    expect(isNoise('Gracias, Ares')).toBe(false);
  });
});

describe('voice-commands: preferencias de escucha', () => {
  // Cambio de requisito (2026-11-06): el Señor pidió escucha autónoma, sin elegir la opción.
  it('VO-10 por defecto: escucha "Ares" y "Oye Ares" sin elegir nada', () => {
    expect(DEFAULT_LISTEN).toEqual({ mode: 'wake', wakeWords: ['oye ares', 'ares'] });
    expect(normalizeListen(null)).toEqual(DEFAULT_LISTEN);
  });

  it('VO-11 valida modo y palabras; descarta lo inválido', () => {
    expect(normalizeListen({ mode: 'wake' })).toEqual({ mode: 'wake', wakeWords: ['oye ares', 'ares'] });
    expect(normalizeListen({ mode: 'siempre' }).mode).toBe('wake');
    expect(normalizeListen({ mode: 'off' }).mode).toBe('off');
    expect(normalizeListen({ wakeWords: ['Hola Ares', '', 42, 'x'.repeat(40), '<script>'] }).wakeWords).toEqual(['hola ares']);
    expect(normalizeListen({ wakeWords: [] }).wakeWords).toEqual(['oye ares', 'ares']);
    expect(normalizeListen({ mode: 'wake' }, { mode: 'off', wakeWords: ['che ares'] })).toEqual({ mode: 'wake', wakeWords: ['che ares'] });
  });
});
