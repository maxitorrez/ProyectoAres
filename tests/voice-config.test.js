import { describe, it, expect } from 'vitest';
import { VOICE_RATES, DEFAULT_VOICE, normalizeVoice, rateById, VOICE_TIMBRES, timbreById } from '../src/core/voice-config.js';

// Cambio de requisito (2026-11-06): el Señor eligió la muestra 5 (davefx + acabado de asistente)
// como voz principal y la 4 (sharvard) como alternativa; la voz original queda como tercera.
describe('voice-config (CA14)', () => {
  it('VC-01 predeterminado: voz activada, velocidad normal, volumen 0.8, timbre asistente', () => {
    expect(DEFAULT_VOICE).toEqual({ enabled: true, rate: 'normal', volume: 0.8, timbre: 'asistente' });
  });

  it('VC-07 timbres: asistente (davefx + efecto), sharvard (hablante 0) y el original', () => {
    expect(VOICE_TIMBRES.map((t) => t.id)).toEqual(['asistente', 'sharvard', 'original']);
    expect(timbreById('asistente')).toMatchObject({ model: 'es_ES-davefx-medium', effect: { pitch: 0.9 } });
    expect(timbreById('sharvard')).toMatchObject({ model: 'es_ES-sharvard-medium', speaker: 0, effect: null });
    expect(timbreById('original')).toMatchObject({ model: 'es_MX-ald-medium', effect: null });
    expect(timbreById('inventado').id).toBe('asistente');
    expect(timbreById('__proto__').id).toBe('asistente');
  });

  it('VC-08 se guarda el timbre elegido; uno inválido conserva el actual', () => {
    expect(normalizeVoice({ timbre: 'sharvard' }).timbre).toBe('sharvard');
    expect(normalizeVoice({ timbre: 'jarvis' }, { ...DEFAULT_VOICE, timbre: 'original' }).timbre).toBe('original');
    expect(normalizeVoice({ volume: 0.5 }, { enabled: true, rate: 'normal', volume: 0.95 }).timbre).toBe('asistente'); // config vieja
  });

  it('VC-02 velocidades lenta, normal y rápida; más rápida = menor length_scale', () => {
    expect(VOICE_RATES.map((r) => r.id)).toEqual(['slow', 'normal', 'fast']);
    expect(rateById('slow').lengthScale).toBeGreaterThan(rateById('normal').lengthScale);
    expect(rateById('fast').lengthScale).toBeLessThan(rateById('normal').lengthScale);
    expect(rateById('inventada')).toEqual(rateById('normal'));
  });

  it('VC-03 sin datos devuelve el predeterminado', () => {
    expect(normalizeVoice(undefined)).toEqual(DEFAULT_VOICE);
    expect(normalizeVoice('fast')).toEqual(DEFAULT_VOICE);
  });

  it('VC-04 cambios parciales sobre el valor actual', () => {
    const cur = { enabled: false, rate: 'fast', volume: 0.3, timbre: 'sharvard' };
    expect(normalizeVoice({ volume: 0.5 }, cur)).toEqual({ enabled: false, rate: 'fast', volume: 0.5, timbre: 'sharvard' });
    expect(normalizeVoice({ enabled: true }, cur)).toEqual({ enabled: true, rate: 'fast', volume: 0.3, timbre: 'sharvard' });
  });

  it('VC-05 volumen se limita a [0, 1]; no numérico conserva el actual', () => {
    expect(normalizeVoice({ volume: 7 }).volume).toBe(1);
    expect(normalizeVoice({ volume: -2 }).volume).toBe(0);
    expect(normalizeVoice({ volume: 'alto' }).volume).toBe(0.8);
    expect(normalizeVoice({ volume: Number.NaN }).volume).toBe(0.8);
  });

  it('VC-06 valores inválidos no se cuelan', () => {
    expect(normalizeVoice({ rate: '__proto__', enabled: 'sí' }))
      .toEqual({ enabled: true, rate: 'normal', volume: 0.8, timbre: 'asistente' });
  });
});
