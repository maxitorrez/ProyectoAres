import { describe, it, expect } from 'vitest';
import { extractText } from '../src/core/message-text.js';

describe('extractText (CA3)', () => {
  it('MT-01 une los bloques de texto del assistant', () => {
    const msg = { type: 'assistant', message: { content: [
      { type: 'text', text: 'Hola' }, { type: 'tool_use', name: 'Read' }, { type: 'text', text: 'Señor' },
    ] } };
    expect(extractText(msg)).toBe('Hola\nSeñor');
  });

  it('MT-02 result success devuelve result', () => {
    expect(extractText({ type: 'result', subtype: 'success', result: 'Listo.' })).toBe('Listo.');
  });

  it('MT-03 result con error devuelve los errores', () => {
    expect(extractText({ type: 'result', subtype: 'error_during_execution', errors: ['falló A', 'falló B'] }))
      .toBe('falló A\nfalló B');
  });

  it('MT-04 mensajes sin texto devuelven cadena vacía', () => {
    expect(extractText({ type: 'system' })).toBe('');
    expect(extractText(null)).toBe('');
    expect(extractText({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: '' }] } })).toBe('');
  });
});
