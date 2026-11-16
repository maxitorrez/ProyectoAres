// Pedidos de varios pasos (evolución, etapa 4 — 2026-11-15).
// División conservadora: es plan local solo si TODAS las partes son acciones válidas por reglas.
// Si alguna parte necesita a Claude, lo coordina Claude (decisión del Señor). «ahí» y los
// pronombres de un paso toman la ruta que dejó el paso anterior.

import { win32 } from 'node:path';
import { validateAction } from './actions.js';
import { classifyByRules, NOT_AN_ORDER } from './task-router.js';

export const MAX_STEPS = 5;
const SPLIT_RE = /\s*(?:;|,\s*(?:y\s+)?(?:despu[eé]s|luego)\s+|,?\s+y\s+(?:despu[eé]s|luego)\s+|,\s+y\s+|\s+y\s+)\s*/i;
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function splitSteps(text) {
  if (typeof text !== 'string') return [];
  return text.split(SPLIT_RE).map((s) => s.trim()).filter(Boolean);
}

export function hasMultiStepMarkers(text) {
  return typeof text === 'string' && splitSteps(text).length > 1;
}

/** Ruta que deja un paso para el siguiente («ahí», «abrila»). */
function leaves({ action, params }) {
  switch (action) {
    case 'crear_carpeta': case 'abrir_ruta': return params.ruta;
    case 'copiar': case 'mover': return win32.join(params.destino, win32.basename(params.origen));
    default: return null;
  }
}
/** Carpeta donde quedó lo del paso anterior (para «ahí»). */
function folderOf(step) {
  if (step.action === 'crear_carpeta') return step.params.ruta;
  if (step.action === 'copiar' || step.action === 'mover') return step.params.destino;
  if (step.action === 'abrir_ruta') return step.params.ruta;
  return null;
}

const THERE_RE = /\s+(?:ah[ií]|all[ií]|adentro|en ella|en [eé]sa carpeta|a [eé]sa carpeta|en esa|a esa)$/i;

/**
 * Arma el plan a partir de las partes. Devuelve:
 * {kind:'plan', steps} | {kind:'claude'} | {kind:'invalid', reason} | {kind:'clarify', question} | null (no es plan).
 */
export function buildPlan(parts, ctx = {}) {
  if (!Array.isArray(parts) || parts.length < 2) return null;
  if (parts.length > MAX_STEPS) return { kind: 'claude' };
  const steps = [];
  for (let i = 0; i < parts.length; i++) {
    let part = parts[i];
    if (NOT_AN_ORDER.test(` ${fold(part)} `)) return null; // «… y no borres nada»: no es un plan
    const prev = steps[i - 1];
    if (prev && THERE_RE.test(part)) {
      const dir = folderOf(prev);
      if (!dir) return { kind: 'clarify', question: `En el paso ${i + 1}, ¿a qué carpeta se refiere con «ahí», Señor?` };
      part = part.replace(THERE_RE, ` a ${dir}`);
    }
    const stepCtx = prev ? { ...ctx, last: leaves(prev) ?? ctx.last } : ctx;
    const r = classifyByRules(part, stepCtx);
    if (!r) return { kind: 'claude' }; // un paso necesita interpretación: Claude coordina el pedido entero
    if (r.needsObject) return { kind: 'clarify', question: `En el paso ${i + 1}, ¿qué cosa, Señor?` };
    if (r.compose?.nombre) return { kind: 'clarify', question: `En el paso ${i + 1}, ¿dónde creo la carpeta «${r.compose.nombre}», Señor? Repítame el pedido con ese dato.` };
    const v = validateAction(r.intent, r.params, stepCtx);
    if (!v.ok) {
      if (v.missing) return { kind: 'clarify', question: `En el paso ${i + 1}: ${v.reason}` };
      return { kind: 'invalid', action: r.intent, reason: `Paso ${i + 1} («${part.slice(0, 60)}»): ${v.reason} No hice ninguno de los pasos.` };
    }
    steps.push({ action: r.intent, params: v.params });
  }
  return { kind: 'plan', steps };
}
