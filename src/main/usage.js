// Servicio de consumo del plan: pide al Claude Agent SDK los datos de /usage
// (porcentaje del plan, renovaciones, en qué se gasta) sin mandar ningún mensaje
// al modelo, y suma los tokens de los transcripts locales de Claude Code.
// La API del SDK es EXPERIMENTAL: si desaparece, el panel lo dice y Ares sigue andando.

import { readdir, stat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildUsageView, tallyTranscriptLines } from '../core/usage-report.js';

const WEEK = 7 * 24 * 3600e3;
const METHOD = 'usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET';

export function createUsageService({
  queryFn, getCwd, readLines, now = Date.now, ttlMs = 60_000, timeoutMs = 25_000,
}) {
  let cached = null; // { at, view }
  let inflight = null;

  async function fetchPlan() {
    let release;
    const hold = new Promise((r) => { release = r; });
    let closed = false;
    // Modo streaming sin mensajes: el CLI arranca y responde pedidos de control, sin turno del modelo.
    const prompt = { [Symbol.asyncIterator]: () => ({ next: async () => { if (!closed) await hold; return { value: undefined, done: true }; } }) };
    const q = queryFn({ prompt, options: { cwd: getCwd() } });
    let timer;
    try {
      if (typeof q?.[METHOD] !== 'function') throw new Error('Este SDK ya no ofrece la consulta de uso (API experimental).');
      return await Promise.race([
        q[METHOD]({ skipBehaviors: false }),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('Se agotó el tiempo esperando a Claude Code.')), timeoutMs); }),
      ]);
    } finally {
      clearTimeout(timer);
      closed = true;
      release();
      try { q?.close?.(); } catch { /* ya cerrada */ }
    }
  }

  async function load() {
    const t = now();
    const [plan, lines] = await Promise.allSettled([fetchPlan(), readLines(t - WEEK)]);
    const view = plan.status === 'fulfilled'
      ? buildUsageView(plan.value, t)
      : { ...buildUsageView(null, t), error: plan.reason?.message ?? String(plan.reason) };
    view.tokens = lines.status === 'fulfilled' ? tallyTranscriptLines(lines.value, t) : null;
    view.updatedAt = t;
    if (plan.status === 'fulfilled') cached = { at: t, view };
    return view;
  }

  async function get({ force = false } = {}) {
    if (!force && cached && now() - cached.at < ttlMs) return cached.view;
    if (!inflight) inflight = load().finally(() => { inflight = null; });
    return inflight;
  }

  return { get };
}

/** Líneas de los transcripts (~/.claude/projects/**\/*.jsonl) modificados desde `since`. */
export function transcriptReader(root) {
  return async function readLines(since) {
    const out = [];
    async function walk(dir, depth) {
      let entries;
      try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const p = join(dir, e.name);
        if (e.isDirectory()) { if (depth < 4) await walk(p, depth + 1); continue; }
        if (!e.name.endsWith('.jsonl')) continue;
        try {
          if ((await stat(p)).mtimeMs < since) continue;
          const text = await readFile(p, 'utf8');
          for (const l of text.split('\n')) if (l.includes('"usage"')) out.push(l);
        } catch { /* archivo en uso o borrado: se omite */ }
      }
    }
    await walk(root, 0);
    return out;
  };
}
