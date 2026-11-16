// Ejecutor común de acciones (evolución, etapa 1 — 2026-11-15).
// validar → confinar rutas con realpath → aprobación según nivel → ejecutar → verificar → registrar.
// Lo usan los pedidos interpretados en local (reglas u Ollama) y las herramientas MCP de Claude.

import { win32 } from 'node:path';
import { randomUUID } from 'node:crypto';
import { CAPABILITIES, MCP_PREFIX, isSensitivePath } from '../core/capabilities.js';
import { validateAction, describeAction, isInsideRoots } from '../core/actions.js';

const PATH_KEYS = ['ruta', 'origen', 'destino', 'carpeta'];
const meta = Object.fromEntries(CAPABILITIES.map((c) => [c.name, c]));

export function createActionRunner({
  getCtx, executors = {}, legacy = {}, realpath, requestApproval, log = () => {},
  now = () => new Date().toISOString(), idGen = randomUUID,
}) {
  const executed = new Set();
  const safeLog = (entry) => { try { log(entry); } catch { /* el registro no cambia el resultado */ } };

  /** Ruta real (o la del ancestro existente más cercano) dentro de las carpetas permitidas. */
  function confine(path, ctx) {
    let probe = path;
    let real = null;
    for (let i = 0; i < 64 && !real; i++) {
      try {
        const r = realpath(probe);
        real = probe === path ? r : win32.join(r, win32.relative(probe, path));
      } catch (err) {
        if (err?.code !== 'ENOENT') return `No se pudo revisar la ruta: ${err?.message ?? err}`;
        const parent = win32.dirname(probe);
        if (parent === probe) return 'La ruta no tiene ninguna carpeta existente.';
        probe = parent;
      }
    }
    if (!real) return 'La ruta no se pudo resolver.';
    if (isSensitivePath(real, { home: ctx.home })) return 'La ruta real es sensible (sistema o credenciales); Ares no la toca.';
    if (!isInsideRoots(real, ctx.roots)) return `La ruta real (${real}) está fuera de las carpetas permitidas.`;
    return null;
  }

  async function run(name, input, { actionId = idGen(), preApproved = false } = {}) {
    if (executed.has(actionId)) return { ok: false, duplicate: true, actionId, text: 'Esa acción ya se ejecutó; no la repito.' };
    const ctx = getCtx();
    const v = validateAction(name, input, ctx);
    if (!v.ok) return { ok: false, actionId, text: v.reason, ...(v.missing ? { missing: v.missing } : {}) };
    const params = v.params;
    const isLegacy = Boolean(legacy[name]) && !executors[name];
    const level = meta[name]?.level ?? 'click';
    const record = (outcome, detail) => {
      if (!isLegacy) safeLog({ ts: now(), tool: name, kind: meta[name]?.kind, level, actionId, input: params, outcome, detail });
    };

    if (!isLegacy) {
      for (const k of PATH_KEYS) {
        if (typeof params[k] !== 'string') continue;
        const why = confine(params[k], ctx);
        if (why) { record('blocked', why); return { ok: false, actionId, text: why }; }
      }
    }

    if (level !== 'free' && !preApproved) {
      const approved = await requestApproval({ toolName: `${MCP_PREFIX}${name}`, voiceOk: level === 'confirm', ...describeAction(name, params) });
      if (!approved) {
        record('rejected');
        executed.add(actionId);
        return { ok: false, rejected: true, actionId, text: 'No lo hice: no fue aprobado.' };
      }
    }

    executed.add(actionId);
    let result;
    try {
      if (executors[name]) {
        result = await executors[name](params);
      } else if (legacy[name]) {
        const r = await legacy[name](params);
        const text = r?.content?.[0]?.text ?? '';
        result = { ok: !r?.isError, verified: !r?.isError, text };
      } else {
        result = { ok: false, text: `La acción ${name} no tiene ejecutor.` };
      }
    } catch (err) {
      const msg = err?.message ?? String(err);
      record('error', msg);
      return { ok: false, actionId, text: `No se pudo: ${msg}` };
    }
    const outcome = result.ok && result.verified ? 'ok' : result.verified === false ? 'unverified' : 'error';
    record(outcome, result.text);
    return { ...result, ok: Boolean(result.ok && result.verified !== false), actionId, params };
  }

  return { run };
}
