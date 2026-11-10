// Apariencias de Ares y nivel de pixelado. Lógica pura: la usan el proceso
// principal (validar y guardar) y el renderer (selector).

export const SKINS = Object.freeze([
  { id: 'hoplita', label: 'Hoplita', hint: 'Ares clásico: bronce y casco corintio' },
  { id: 'espartano', label: 'Espartano exiliado', hint: 'Curtido en batalla, hachas gemelas' },
  { id: 'celeste', label: 'Armadura celeste', hint: 'Placas brillantes, alas y constelaciones' },
  { id: 'oscuro', label: 'Ares oscuro', hint: 'Obsidiana y brasas' },
  { id: 'centurion', label: 'Centurión', hint: 'Legionario: escudo y pilum' },
]);

// size = lado del "pixel" en unidades del dibujo (viewBox 220 x 262).
export const PIXEL_LEVELS = Object.freeze([
  { id: 'off', label: 'Vectorial', size: 0 },
  { id: 'fine', label: 'Pixel fino', size: 4 },
  { id: 'coarse', label: 'Pixel grueso', size: 8 },
]);

export const DEFAULT_APPEARANCE = Object.freeze({ skin: 'hoplita', pixel: 'off' });

const skinIds = new Set(SKINS.map((s) => s.id));
const pixelIds = new Set(PIXEL_LEVELS.map((p) => p.id));

const pick = (value, valid) => (typeof value === 'string' && valid.has(value) ? value : undefined);

// Devuelve siempre una apariencia válida. `current` permite cambios parciales.
export function normalizeAppearance(input, current = DEFAULT_APPEARANCE) {
  const base = {
    skin: pick(current?.skin, skinIds) ?? DEFAULT_APPEARANCE.skin,
    pixel: pick(current?.pixel, pixelIds) ?? DEFAULT_APPEARANCE.pixel,
  };
  if (!input || typeof input !== 'object') return base;
  return {
    skin: 'skin' in input ? (pick(input.skin, skinIds) ?? DEFAULT_APPEARANCE.skin) : base.skin,
    pixel: 'pixel' in input ? (pick(input.pixel, pixelIds) ?? DEFAULT_APPEARANCE.pixel) : base.pixel,
  };
}
