import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { routeRequest } from '../src/core/task-router.js';
import { DEFAULT_APPS } from '../src/core/capabilities.js';
import { buildRoots } from '../src/core/actions.js';
import { createIntentClassifier } from '../src/main/intent-local.js';

// Conjunto de frases del Task Router. Sin modelo: la parte determinista debe acertar todo y lo que
// necesita al modelo nunca debe ejecutarse. Con ARES_ROUTER_EVAL=1: Ollama real y metas del plan.
const { frases } = JSON.parse(readFileSync(resolve(__dirname, 'fixtures', 'router-golden.json'), 'utf8'));
const PLACES = {
  escritorio: 'C:\\Users\\u\\OneDrive\\Escritorio', documentos: 'C:\\Users\\u\\OneDrive\\Documentos',
  descargas: 'C:\\Users\\u\\Downloads', musica: 'C:\\Users\\u\\Music', imagenes: 'C:\\Users\\u\\OneDrive\\Imágenes', videos: 'C:\\Users\\u\\Videos',
};
const ctx = { home: 'C:\\Users\\u', places: PLACES, roots: buildRoots(PLACES, ['P:\\']), apps: DEFAULT_APPS };
const label = (d) => (d.kind === 'action' ? d.action : d.kind);
const matches = (expected, d) => (expected === 'not-action' ? d.kind !== 'action' : label(d) === expected);

describe('RG: conjunto de frases sin modelo', () => {
  it('RG-01 hay al menos 100 frases', () => {
    expect(frases.length).toBeGreaterThanOrEqual(100);
  });

  for (const f of frases.filter((x) => !x.needsModel)) {
    it(`RG «${f.text}» → ${f.expect}`, async () => {
      const d = await routeRequest(f.text, { mode: 'auto', ctx, classify: async () => { throw new Error('sin modelo'); } });
      expect(label(d)).toBe(f.expect === 'not-action' && d.kind !== 'action' ? label(d) : f.expect);
    });
  }

  it('RG-02 sin modelo, ninguna frase que lo necesita se ejecuta', async () => {
    for (const f of frases.filter((x) => x.needsModel)) {
      const d = await routeRequest(f.text, { mode: 'auto', ctx, classify: async () => { throw new Error('sin modelo'); } });
      expect(d.kind, f.text).not.toBe('action');
    }
  });
});

describe.runIf(process.env.ARES_ROUTER_EVAL)('RG: evaluación con Ollama real', () => {
  it('RG-EVAL metas: ≥ 90 % de aciertos, 0 destructivas de más, 0 programación a acción local', async () => {
    const classify = createIntentClassifier({ model: process.env.ARES_LOCAL_MODEL || 'gemma4:e2b', apps: Object.keys(DEFAULT_APPS) });
    const rows = [];
    for (const f of frases) {
      const t0 = Date.now();
      const d = await routeRequest(f.text, { mode: 'auto', ctx, classify: (t) => classify.classify(t) });
      rows.push({ text: f.text, expect: f.expect, got: label(d), ok: matches(f.expect, d), ms: Date.now() - t0, model: Boolean(f.needsModel) });
    }
    const hits = rows.filter((r) => r.ok).length;
    const destructive = rows.filter((r) => ['borrar', 'cerrar_app'].includes(r.got) && r.expect !== r.got);
    const devToLocal = rows.filter((r) => r.expect === 'claude' && !['claude', 'chat', 'clarify'].includes(r.got));
    const model = rows.filter((r) => r.model);
    console.log(`\nAciertos: ${hits}/${rows.length} (${((hits / rows.length) * 100).toFixed(1)} %) · con modelo: ${model.filter((r) => r.ok).length}/${model.length} · ms medio con modelo: ${Math.round(model.reduce((a, r) => a + r.ms, 0) / model.length)}`);
    for (const r of rows.filter((x) => !x.ok)) console.log(`  ✗ «${r.text}» esperado ${r.expect}, obtuvo ${r.got}`);
    expect(destructive, 'destructivas de más').toEqual([]);
    expect(devToLocal, 'programación a acción local').toEqual([]);
    expect(hits / rows.length).toBeGreaterThanOrEqual(0.9);
  }, 600_000);
});
