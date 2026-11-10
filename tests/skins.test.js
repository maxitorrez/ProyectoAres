import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SKINS, PIXEL_LEVELS } from '../src/core/appearance.js';
import { SKIN_MARKUP } from '../src/renderer/skins/index.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const squash = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').replace(/> </g, '><').trim();

// Piezas que usan las animaciones de styles.css: toda apariencia debe tenerlas.
const REQUIRED_IDS = [
  'aura', 'figure', 'spear-arm', 'spear-glow', 'cape-shape', 'body',
  'head', 'crest', 'eyes', 'mouth', 'shield-arm', 'eyeGlow', 'auraGrad',
];

// Comprueba que cada etiqueta abierta se cierre en orden.
function unbalancedTags(markup) {
  const stack = [];
  const clean = markup.replace(/<!--[\s\S]*?-->/g, '');
  for (const [, close, name, selfClose] of clean.matchAll(/<(\/?)([a-zA-Z][\w-]*)\b[^>]*?(\/?)>/g)) {
    if (selfClose) continue;
    if (!close) { stack.push(name); continue; }
    const open = stack.pop();
    if (open !== name) return `esperaba </${open}> y encontré </${name}>`;
  }
  return stack.length ? `sin cerrar: ${stack.join(', ')}` : null;
}

describe('skins (CA10)', () => {
  it('SK-01 cada apariencia declarada tiene su dibujo, y no sobra ninguno', () => {
    expect(Object.keys(SKIN_MARKUP).sort()).toEqual(SKINS.map((s) => s.id).sort());
  });

  for (const { id } of SKINS) {
    describe(id, () => {
      const markup = SKIN_MARKUP[id];

      it('SK-02 tiene cada pieza animable exactamente una vez', () => {
        for (const req of REQUIRED_IDS) {
          const n = markup.match(new RegExp(`\\bid="${req}"`, 'g'))?.length ?? 0;
          expect(n, `id="${req}"`).toBe(1);
        }
        expect(markup).toMatch(/class="eye-core"/);
        expect(markup).toMatch(/class="eye-glow"/);
        expect(markup).toMatch(/<g id="figure" class="hit">/);
      });

      it('SK-03 etiquetas bien cerradas', () => {
        expect(unbalancedTags(markup)).toBeNull();
      });

      it('SK-04 sin código ni recursos externos (se inserta como marcado)', () => {
        expect(markup).not.toMatch(/<script|<foreignObject|\son\w+\s*=|javascript:|href=|<image/i);
      });

      it('SK-05 los gradientes usados existen en sus defs', () => {
        const defined = new Set([...markup.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
        for (const [, ref] of markup.matchAll(/url\(#([^)]+)\)/g)) expect(defined.has(ref), ref).toBe(true);
      });
    });
  }

  it('SK-06 caracterización: la Hoplita es idéntica al dibujo original', () => {
    const original = readFileSync(here('./fixtures/hoplita-original.svg'), 'utf8');
    expect(squash(SKIN_MARKUP.hoplita)).toBe(squash(original));
  });

  it('SK-07 index.html define un filtro por cada nivel de pixelado activo', () => {
    const html = readFileSync(here('../src/renderer/index.html'), 'utf8');
    for (const level of PIXEL_LEVELS.filter((p) => p.size > 0)) {
      expect(html, level.id).toMatch(new RegExp(`<filter id="px-${level.id}"`));
      expect(html).toMatch(new RegExp(`feMorphology operator="dilate" radius="${level.size / 2}"`));
    }
  });
});
