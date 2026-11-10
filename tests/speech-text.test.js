import { describe, it, expect } from 'vitest';
import { toSpeech, splitSentences, MAX_SPOKEN_CHARS } from '../src/core/speech-text.js';

describe('speech-text: markdown → texto hablable (CA13)', () => {
  it('ST-01 quita marcas de formato y conserva las palabras', () => {
    expect(toSpeech('## Resumen\n**Listo**, Señor. Use _esto_.')).toBe('Resumen. Listo, Señor. Use esto.');
  });

  it('ST-02 un bloque de código no se lee: se avisa que quedó en el chat', () => {
    const out = toSpeech('Así:\n```js\nconst x = 1;\n```\nY listo.');
    expect(out).not.toMatch(/const|```/);
    expect(out).toMatch(/código en el chat/);
    expect(out).toMatch(/Y listo\./);
  });

  it('ST-03 código en línea se lee sin comillas invertidas', () => {
    expect(toSpeech('Abra `package.json` ahora.')).toBe('Abra package.json ahora.');
  });

  it('ST-04 enlaces: se lee el texto; una URL suelta se nombra como enlace', () => {
    expect(toSpeech('Vea [la guía](https://x.com/a).')).toBe('Vea la guía.');
    expect(toSpeech('Vea https://x.com/a/b?c=1 hoy.')).toBe('Vea el enlace hoy.');
  });

  it('ST-05 listas y tablas quedan como frases separadas', () => {
    const out = toSpeech('- uno\n- dos\n\n| a | b |\n|---|---|\n| 1 | 2 |');
    expect(out).not.toMatch(/[|\-]{2,}|^- /m);
    expect(out).toMatch(/uno\. dos\./);
  });

  it('ST-06 se quitan emojis y símbolos decorativos', () => {
    expect(toSpeech('⚔️ Victoria ✅ total 🛡️')).toBe('Victoria total');
  });

  it('ST-07 entradas vacías o no texto devuelven cadena vacía', () => {
    for (const v of [undefined, null, 42, {}, '', '   ', '```\ncodigo\n```'.replace(/codigo/, '')]) {
      expect(typeof toSpeech(v)).toBe('string');
    }
    expect(toSpeech(undefined)).toBe('');
    expect(toSpeech('   ')).toBe('');
  });

  it('ST-08 un texto muy largo se corta en una frase y remite al chat', () => {
    const long = 'Esta es una frase de prueba bastante larga. '.repeat(80);
    const out = toSpeech(long);
    expect(out.length).toBeLessThanOrEqual(MAX_SPOKEN_CHARS + 40);
    expect(out).toMatch(/\.\s*El resto está en el chat\.$/);
  });
});

describe('speech-text: división en frases (CA13)', () => {
  it('ST-09 divide por puntuación final y conserva el orden', () => {
    expect(splitSentences('Hola, Señor. ¿Listo? ¡Vamos! Fin…'))
      .toEqual(['Hola, Señor.', '¿Listo?', '¡Vamos!', 'Fin…']);
  });

  it('ST-10 une fragmentos muy cortos con el siguiente', () => {
    expect(splitSentences('Sí. Eso haré ahora mismo, Señor.')).toEqual(['Sí. Eso haré ahora mismo, Señor.']);
  });

  it('ST-11 una frase demasiado larga se parte sin superar el máximo', () => {
    const parts = splitSentences(`${'palabra, '.repeat(60)}fin.`, 120);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(120);
    expect(parts.join(' ').replace(/\s+/g, ' ')).toBe(`${'palabra, '.repeat(60)}fin.`.replace(/\s+/g, ' ').trim());
  });

  it('ST-12 entrada vacía da lista vacía', () => {
    expect(splitSentences('')).toEqual([]);
    expect(splitSentences(undefined)).toEqual([]);
  });
});
