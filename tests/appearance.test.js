import { describe, it, expect } from 'vitest';
import {
  SKINS, PIXEL_LEVELS, DEFAULT_APPEARANCE, normalizeAppearance,
} from '../src/core/appearance.js';

describe('appearance (CA10, CA11)', () => {
  it('AP-01 la Hoplita (forma original) es la primera y la predeterminada', () => {
    expect(SKINS[0].id).toBe('hoplita');
    expect(DEFAULT_APPEARANCE).toEqual({ skin: 'hoplita', pixel: 'off' });
  });

  it('AP-02 hay al menos cinco apariencias con id y nombre únicos', () => {
    expect(SKINS.length).toBeGreaterThanOrEqual(5);
    expect(new Set(SKINS.map((s) => s.id)).size).toBe(SKINS.length);
    for (const s of SKINS) expect(s.label).toMatch(/\S/);
  });

  it('AP-03 niveles de pixelado: apagado, fino y grueso; el grueso tiene pixeles más grandes', () => {
    expect(PIXEL_LEVELS.map((p) => p.id)).toEqual(['off', 'fine', 'coarse']);
    const size = Object.fromEntries(PIXEL_LEVELS.map((p) => [p.id, p.size]));
    expect(size.off).toBe(0);
    expect(size.fine).toBeGreaterThan(0);
    expect(size.coarse).toBeGreaterThan(size.fine);
  });

  it('AP-04 sin datos devuelve la apariencia predeterminada', () => {
    expect(normalizeAppearance(undefined)).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance('espartano')).toEqual(DEFAULT_APPEARANCE);
  });

  it('AP-05 conserva valores válidos', () => {
    expect(normalizeAppearance({ skin: 'espartano', pixel: 'coarse' }))
      .toEqual({ skin: 'espartano', pixel: 'coarse' });
  });

  it('AP-06 valores inválidos vuelven al predeterminado por separado', () => {
    expect(normalizeAppearance({ skin: 'kratos', pixel: 'fine' })).toEqual({ skin: 'hoplita', pixel: 'fine' });
    expect(normalizeAppearance({ skin: 'celeste', pixel: 'ultra' })).toEqual({ skin: 'celeste', pixel: 'off' });
    expect(normalizeAppearance({ skin: '__proto__', pixel: 'toString' })).toEqual(DEFAULT_APPEARANCE);
  });

  it('AP-07 descarta claves extra', () => {
    expect(normalizeAppearance({ skin: 'oscuro', pixel: 'off', evil: '<script>' }))
      .toEqual({ skin: 'oscuro', pixel: 'off' });
  });

  it('AP-08 un cambio parcial se combina con la apariencia actual', () => {
    const current = { skin: 'centurion', pixel: 'fine' };
    expect(normalizeAppearance({ pixel: 'off' }, current)).toEqual({ skin: 'centurion', pixel: 'off' });
    expect(normalizeAppearance({ skin: 'celeste' }, current)).toEqual({ skin: 'celeste', pixel: 'fine' });
  });
});
