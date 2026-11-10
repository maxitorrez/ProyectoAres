import { describe, it, expect } from 'vitest';
import { STATES, stateForMessage } from '../src/core/avatar-state.js';

const assistant = (content) => ({ type: 'assistant', message: { content } });

describe('stateForMessage (CA2)', () => {
  it('AS-01 system init → pensando', () => {
    expect(stateForMessage({ type: 'system', subtype: 'init' }, STATES.IDLE)).toBe(STATES.THINKING);
  });

  it('AS-02 assistant con tool_use → trabajando', () => {
    const msg = assistant([{ type: 'text', text: 'Voy a leer' }, { type: 'tool_use', name: 'Read', input: {} }]);
    expect(stateForMessage(msg, STATES.THINKING)).toBe(STATES.WORKING);
  });

  it('AS-03 assistant con texto → hablando', () => {
    expect(stateForMessage(assistant([{ type: 'text', text: 'Hola, Señor' }]), STATES.THINKING)).toBe(STATES.TALKING);
  });

  it('AS-04 assistant solo con thinking → pensando', () => {
    expect(stateForMessage(assistant([{ type: 'thinking', thinking: '' }]), STATES.TALKING)).toBe(STATES.THINKING);
  });

  it('AS-05 texto vacío o en blanco no cambia a hablando', () => {
    expect(stateForMessage(assistant([{ type: 'text', text: '   ' }]), STATES.WORKING)).toBe(STATES.WORKING);
  });

  it('AS-06 result success → éxito', () => {
    expect(stateForMessage({ type: 'result', subtype: 'success', is_error: false }, STATES.TALKING)).toBe(STATES.SUCCESS);
  });

  it('AS-07 result con error (subtype o is_error) → error', () => {
    expect(stateForMessage({ type: 'result', subtype: 'error_during_execution', is_error: true }, STATES.WORKING)).toBe(STATES.ERROR);
    expect(stateForMessage({ type: 'result', subtype: 'success', is_error: true }, STATES.WORKING)).toBe(STATES.ERROR);
  });

  it('AS-08 mensajes desconocidos o inválidos conservan el estado actual', () => {
    expect(stateForMessage({ type: 'rate_limit_event' }, STATES.WORKING)).toBe(STATES.WORKING);
    expect(stateForMessage(null, STATES.TALKING)).toBe(STATES.TALKING);
    expect(stateForMessage({ type: 'assistant' }, STATES.THINKING)).toBe(STATES.THINKING);
  });

  it('AS-09 expone exactamente los 7 estados del criterio CA2', () => {
    expect(Object.values(STATES).sort()).toEqual(
      ['error', 'idle', 'success', 'talking', 'thinking', 'waiting', 'working'],
    );
  });
});
