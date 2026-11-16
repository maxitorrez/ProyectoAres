// Task Router de Ares (evolución, etapa 2 — 2026-11-15).
// 1) reglas instantáneas en español; 2) programación/análisis → Claude sin consultar al modelo;
// 3) charla → chat local; 4) lo demás lo interpreta Ollama con JSON fijo. Todo dato pasa por
// validateAction. El modelo solo interpreta: nunca ejecuta, y no puede volver destructiva una
// frase que no lo pide. Ante la duda, Claude (modo automático).

import { win32 } from 'node:path';
import { resolveApp } from './capabilities.js';
import { validateAction, resolvePlace, isInsideRoots, missingQuestion } from './actions.js';
import { routeFor } from './chat-route.js';
import { buildPlan, splitSteps, hasMultiStepMarkers } from './task-plan.js';

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const stripQuotes = (s) => s.trim().replace(/^["'«“](.*)["'»”]$/s, '$1').trim();
const stripArticle = (s) => s.replace(/^(el|la|los|las|un|una|mi|mis)\s+/i, '').trim();
const isAbs = (s) => /^[a-z]:[\\/]/i.test(s);
const looksLikeFile = (s) => isAbs(s) || /\.[\w]{1,6}$/.test(s);

/* ---------- 1. Reglas ---------- */

const SITES = {
  youtube: 'youtube.com', google: 'google.com', gmail: 'mail.google.com', 'mercado libre': 'mercadolibre.com.ar',
  mercadolibre: 'mercadolibre.com.ar', netflix: 'netflix.com', facebook: 'facebook.com', instagram: 'instagram.com',
  twitter: 'x.com', x: 'x.com', github: 'github.com', 'whatsapp web': 'web.whatsapp.com', linkedin: 'linkedin.com',
  'google drive': 'drive.google.com', drive: 'drive.google.com', chatgpt: 'chatgpt.com', wikipedia: 'es.wikipedia.org',
};

const RE = {
  open: /^(?:abr[ií](?:me|le)?|abr[ae]|abrir|inici[aá]|lanz[aá])\s+(.+)$/i,
  music: /^(pon[eé](?:me)?|pone|ponga|toc[aá](?:me)?|reproduc[ií](?:me)?|reproduce|reproduzca|quiero escuchar|escuch[aá])\s+(.+)$/i,
  musicNoun: /^(?:(?:un|una|unos|unas|algo de|alg[uú]n)\s+)?(?:m[uú]sica|canci[oó]n(?:es)?|temas?)\b\s*(?:(?:de|del)\s+)?(.*)$/i,
  webA: /^(?:busc[aá](?:me)?|busque|googl?e[aá])\s+en\s+(?:google|internet|la\s+web)\s+(.+)$/i,
  webB: /^(?:busc[aá](?:me)?|busque|mostr[aá]me|fijate)\s+(.+?)\s+en\s+(?:google|internet|la\s+web)$/i,
  file: /^(?:busc[aá](?:me)?|busque|encontr[aá](?:me)?|d[oó]nde\s+est[aá])\s+(?:(?:el|la|mi|un|una)\s+)?(?:archivo|documento|foto)\s+(?:(?:de|del)\s+)?(.+?)(?:\s+en\s+(.+))?$/i,
  mkdir: /^(?:cre[aá](?:me)?|cree|hac[eé](?:me)?|haga)\s+(?:una\s+)?(?:nueva\s+)?carpeta\s+(?:nueva\s+)?(?:llamada\s+|que\s+se\s+llame\s+)?(.+?)(?:\s+en\s+(.+))?$/i,
  copyMoveFrom: /^(copi[aá](?:me)?|copie|duplic[aá]|mov[eé](?:me)?|mueva|pas[aá](?:me)?|llev[aá](?:me)?)\s+(.+?)\s+(?:de|desde|del)\s+(.+?)\s+(?:a|al|hacia|en)\s+(.+)$/i,
  copyMoveTo: /^(copi[aá](?:me)?|copie|duplic[aá]|mov[eé](?:me)?|mueva|pas[aá](?:me)?|llev[aá](?:me)?)\s+(.+?)\s+(?:a|al|hacia)\s+(.+)$/i,
  del: /^(?:borr[aá](?:me)?|borre|elimin[aá](?:me)?|elimine)\s+(.+?)(?:\s+(?:de|del|desde)\s+(.+))?$/i,
  close: /^(?:cerr[aá](?:me)?|cierre|cierra|cerrar|mat[aá])\s+(?:(?:el|la)\s+)?(?:(?:programa|aplicaci[oó]n)\s+)?(.+)$/i,
};

const isCopy = (verb) => /^(copi|duplic)/i.test(fold(verb));
const placeOrRaw = (s, places) => resolvePlace(s, places) ?? stripQuotes(s);
const clean = (text) => text.trim()
  .replace(/^(?:(?:oye\s+)?ares[,\s]+)?(?:por\s+favor[,\s]+)?/i, '')
  .replace(/[\s.!¡?¿]+$/, '')
  .replace(/[,\s]+por\s+favor$/i, '')
  .trim();

// Pronombres al comienzo (etapa 3): «abrila», «movelo a documentos», «borrala», «abrí eso».
const PRONOUN_RE = /^(abr[ií]|abr[ae]|copi[aá]|mov[eé]|pas[aá]|llev[aá]|borr[aá]|elimin[aá])(la|lo|las|los)(?:\s+(?:a|al|hacia|en)\s+(.+))?$/i;
const PRONOUN_INTENT = { abr: 'abrir_ruta', cop: 'copiar', mov: 'mover', pas: 'mover', lle: 'mover', bor: 'borrar', eli: 'borrar' };

function pronounRule(t, { places, last }) {
  const m = t.match(PRONOUN_RE) ?? (/^abr[ií]\s+eso$/i.test(t) ? ['', 'abrí', 'eso', undefined] : null);
  if (!m) return null;
  const intent = PRONOUN_INTENT[fold(m[1]).slice(0, 3)];
  if (!last) return { intent, params: {}, needsObject: true };
  if (intent === 'abrir_ruta' || intent === 'borrar') return { intent, params: { ruta: last } };
  return { intent, params: { origen: last, ...(m[3] ? { destino: placeOrRaw(m[3], places) } : {}) } };
}

/** Intención por reglas, o null si ninguna aplica con seguridad. */
export function classifyByRules(text, { places = {}, apps = {}, last = null } = {}) {
  if (typeof text !== 'string') return null;
  const t = clean(text);
  if (!t || t.length > 200) return null;
  let m;
  const p = pronounRule(t, { places, last });
  if (p) return p;

  if ((m = t.match(RE.mkdir))) {
    const nombre = stripQuotes(m[1]);
    if (!m[2]) return { intent: 'crear_carpeta', params: {}, compose: { nombre } };
    const place = resolvePlace(m[2], places);
    return { intent: 'crear_carpeta', params: { ruta: place ? win32.join(place, nombre) : `${stripQuotes(m[2])}\\${nombre}` } };
  }
  if ((m = t.match(RE.webA) || t.match(RE.webB))) return { intent: 'buscar_web', params: { consulta: m[1].trim() } };
  if ((m = t.match(RE.file))) {
    return { intent: 'buscar_archivo', params: { nombre: stripQuotes(m[1]), ...(m[2] ? { carpeta: m[2].trim() } : {}) } };
  }
  if ((m = t.match(RE.music))) {
    const verb = fold(m[1]);
    const noun = m[2].match(RE.musicNoun);
    if (noun) return { intent: 'musica', params: { consulta: noun[1].trim() } };
    if (/^(reproduc|quiero escuchar|escuch)/.test(verb)) return { intent: 'musica', params: { consulta: m[2].trim() } };
    return null; // «poné el modo oscuro» no es música
  }
  if ((m = t.match(RE.copyMoveFrom))) {
    const file = stripQuotes(stripArticle(m[2]));
    if (!looksLikeFile(file)) return null;
    const from = resolvePlace(m[3], places) ?? (isAbs(m[3]) ? m[3] : null);
    if (!from && !isAbs(file)) return null;
    return { intent: isCopy(m[1]) ? 'copiar' : 'mover', params: { origen: isAbs(file) ? file : win32.join(from, file), destino: placeOrRaw(m[4], places) } };
  }
  if ((m = t.match(RE.copyMoveTo))) {
    const file = stripQuotes(stripArticle(m[2]));
    if (!isAbs(file)) return null;
    return { intent: isCopy(m[1]) ? 'copiar' : 'mover', params: { origen: file, destino: placeOrRaw(m[3], places) } };
  }
  if ((m = t.match(RE.del))) {
    // «borrá mi carpeta de documentos» = la carpeta Documentos entera (se rechaza), no una llamada «carpeta».
    if (m[2] && /^(?:(?:el|la|mi|mis|toda\s+la)\s+)?(?:carpeta|carpetas)$/i.test(m[1].trim())) {
      return { intent: 'borrar', params: { ruta: resolvePlace(m[2], places) ?? stripQuotes(m[2]) } };
    }
    const target = stripQuotes(stripArticle(m[1].replace(/^(?:el\s+)?(?:archivo|la\s+carpeta|carpeta)\s+/i, '')));
    if (m[2]) {
      const from = resolvePlace(m[2], places) ?? (isAbs(m[2]) ? m[2] : null);
      if (from && !isAbs(target)) return { intent: 'borrar', params: { ruta: win32.join(from, target) } };
    }
    return { intent: 'borrar', params: { ruta: resolvePlace(target, places) ?? target } };
  }
  if ((m = t.match(RE.close))) return { intent: 'cerrar_app', params: { nombre: stripArticle(m[1]) } };
  if ((m = t.match(RE.open))) {
    let target = stripArticle(m[1]);
    const folder = target.match(/^carpeta\s+(?:de\s+)?(.+)$/i);
    if (folder) {
      const place = resolvePlace(folder[1], places);
      return place ? { intent: 'abrir_ruta', params: { ruta: place } } : null;
    }
    if (resolveApp(target, apps)) return { intent: 'abrir_app', params: { nombre: target } };
    const site = SITES[fold(target)];
    if (site) return { intent: 'abrir_web', params: { url: site } };
    if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(target)) return { intent: 'abrir_web', params: { url: target } };
    const place = resolvePlace(target, places);
    if (place) return { intent: 'abrir_ruta', params: { ruta: place } };
    target = null;
    return null;
  }
  return null;
}

/* ---------- 2. Programación y análisis: Claude directo ---------- */

const TECH_RE = /```|https?:\/\/\S+\.(js|ts|py)|\.(js|ts|tsx|jsx|py|cs|java|go|rs|php|sql|json|yml|yaml)\b/i;
const DEV_RE = /(codigo|refactor|\btest|pruebas?\b|commit|\bgit\b|\bnpm\b|\bapi\b|proyecto|documenta(r|cion)?\b|analiz|implement|program|funcion|\bbug|error|depur|debug|compil|deploy|servidor|base de datos|\bskill|arquitect|revis|correg|corregi|arregl|explic|resum|investig|planific|disen|readme|repositorio|endpoint|script|\bmigr|tdd|\bsql\b)/;
export const isDevRequest = (text) => typeof text === 'string' && (text.length > 160 || TECH_RE.test(text) || DEV_RE.test(fold(text)));

/* ---------- 3. Charla: solo si no hay indicio de acción ---------- */

const ACTION_HINT = /(tir[a]me|metele|ponele|\bplay\b|llev[a]me|mostr[a]|\bpon[e]|\bpone|\babr|\bcerr|\bcierr|\bbusc|reproduc|escuch|\bcre[a]|\bcopi|\bmov[e]|\bmueve|\bborr|elimin|\bpas[a]|\bir a\b|entr[a] a|quiero ver|youtube|netflix|google|spotify|musica|cancion|carpeta|archivo|\bweb\b|sitio|pagina|\bhac[e]|fijate|\barm[a]|prepar|organiz|orden[a]|guard[a]|descarg|\bmand[a]|envi[a])/;
const isSmallTalk = (text) => routeFor(text, 'auto') === 'local' && !ACTION_HINT.test(fold(text));

/* ---------- 4. Salida del modelo ---------- */

export const MODEL_INTENTS = Object.freeze([
  'abrir_app', 'abrir_ruta', 'abrir_web', 'buscar_web', 'musica', 'buscar_archivo',
  'crear_carpeta', 'copiar', 'mover', 'borrar', 'cerrar_app', 'charla', 'claude', 'aclarar',
]);
const PARAM_KEYS = ['nombre', 'consulta', 'url', 'ruta', 'origen', 'destino', 'carpeta'];

/** Limpia la respuesta JSON del modelo: intención conocida y solo parámetros de texto conocidos. */
export function normalizeModelIntent(obj) {
  if (!obj || typeof obj !== 'object' || typeof obj.intent !== 'string' || !MODEL_INTENTS.includes(obj.intent)) return null;
  const params = {};
  const src = obj.params && typeof obj.params === 'object' ? obj.params : {};
  for (const k of PARAM_KEYS) {
    if (typeof src[k] === 'string' && src[k].trim()) params[k] = src[k].trim().slice(0, 200);
  }
  if (obj.intent === 'crear_carpeta' && params.nombre && params.ruta && !fold(params.ruta).endsWith(fold(params.nombre))) {
    params.ruta = `${params.ruta}\\${params.nombre}`;
  }
  if (obj.intent === 'crear_carpeta') delete params.nombre;
  return { intent: obj.intent, params };
}

// Lo que el modelo devuelve solo vale si la frase lo pide con su verbo (TR-D07).
const VERB_GUARD = {
  borrar: /(borr|elimin|papelera|\btir[a])/,
  cerrar_app: /(\bcerr|\bcierr|\bmat[a]\b|\bmata)/,
  mover: /(\bmov|\bmuev|\bpas[a]|\bllev|traslad)/,
  copiar: /(\bcopi|duplic)/,
  crear_carpeta: /(\bcre[ae]|\bhac[e]|\bhaga|nueva carpeta|carpeta nueva)/,
};

// Negaciones y preguntas no son órdenes (frase real «no cierres el spotify», 2026-11-15).
const RISKY = new Set(['borrar', 'cerrar_app', 'mover', 'copiar', 'crear_carpeta']);
export const NOT_AN_ORDER = /(^|[\s,¿¡])(no|nunca|jamas|ni)\s|\?|^¿|(^|\s)(que pasa si|se puede|puedo|podria|deberia|conviene|hace falta)\s/;

/* ---------- Decisión ---------- */

const clarify = (question, pending) => ({ kind: 'clarify', question, ...(pending ? { pending } : {}) });
const GENERIC_QUESTION = '¿Me lo explica un poco más, Señor? No quiero hacer algo distinto de lo que pide.';

/** Valida una intención y la convierte en acción, aclaración o motivo. */
function decide(intent, params, ctx, { source, compose } = {}) {
  // Un lugar sin archivo («de descargas») cuenta como dato faltante, no como carpeta entera.
  for (const key of ['origen', 'ruta']) {
    if (!['copiar', 'mover', 'borrar'].includes(intent) || typeof params[key] !== 'string') continue;
    const place = resolvePlace(params[key], ctx.places);
    if (place && isInsideRoots(place, ctx.roots) === 'root' && source !== 'rules') {
      const rest = { ...params };
      delete rest[key];
      return clarify(missingQuestion(key), { action: intent, params: rest, missing: key, compose: { dir: place } });
    }
  }
  const v = validateAction(intent, params, ctx);
  if (v.ok) return { kind: 'action', action: intent, params: v.params, source };
  if (v.missing) {
    const question = compose?.nombre ? `¿Dónde creo la carpeta «${compose.nombre}», Señor?` : v.reason;
    return clarify(question, { action: intent, params, missing: v.missing, ...(compose ? { compose } : {}) });
  }
  return { kind: 'invalid', action: intent, reason: v.reason, source };
}

/**
 * Decide qué hacer con un pedido.
 * @returns {Promise<{kind:'action',action,params,source}|{kind:'chat'}|{kind:'claude'}|{kind:'clarify',question,pending?}|{kind:'invalid',action,reason}|{kind:'local-only'}>}
 */
export async function routeRequest(text, { mode = 'auto', ctx = {}, classify } = {}) {
  if (mode === 'claude') return { kind: 'claude' };
  const toClaude = mode === 'local' ? { kind: 'local-only' } : { kind: 'claude' };
  if (typeof text !== 'string' || !text.trim()) return toClaude;

  // Etapa 4: si TODAS las partes son acciones completas, gana el plan («buscá … y abrí la calculadora»).
  // Si no, la frase entera («recetas de pizza y empanadas» es una sola búsqueda). Si tampoco,
  // lo que haya dicho el plan (inválido, aclarar o Claude coordina).
  const r = classifyByRules(text, ctx);
  const whole = r ? (r.needsObject ? clarify('¿Qué cosa, Señor? No sé a qué se refiere.') : decide(r.intent, r.params, ctx, { source: 'rules', compose: r.compose })) : null;
  const plan = hasMultiStepMarkers(text) ? buildPlan(splitSteps(text), ctx) : null;
  if (plan?.kind === 'plan') return plan;
  if (whole?.kind === 'action') return whole;
  if (plan?.kind === 'claude') return toClaude;
  if (plan) return plan;
  if (whole) return whole;
  if (isDevRequest(text)) return toClaude;
  if (isSmallTalk(text) || (mode === 'local' && !classify)) return { kind: 'chat' };

  let raw;
  try { raw = await classify?.(text); } catch { return mode === 'local' ? { kind: 'chat' } : toClaude; }
  const intent = normalizeModelIntent(raw);
  if (!intent || intent.intent === 'claude') return toClaude;
  if (intent.intent === 'charla') return { kind: 'chat' };
  if (intent.intent === 'aclarar') return clarify(GENERIC_QUESTION);
  const guard = VERB_GUARD[intent.intent];
  if (guard && !guard.test(fold(text))) return toClaude;
  if (RISKY.has(intent.intent) && NOT_AN_ORDER.test(fold(text))) return clarify(GENERIC_QUESTION);
  const d = decide(intent.intent, intent.params, ctx, { source: 'model' });
  if (d.kind === 'invalid' && mode !== 'local') return toClaude; // el modelo pudo entender mal: que lo vea Claude
  return d;
}

/** Completa un pedido pendiente con la respuesta del Señor. */
export function fillPending(pending, text, ctx = {}) {
  if (!pending || typeof text !== 'string' || !text.trim()) return null;
  const answer = stripQuotes(clean(text));
  const params = { ...pending.params };
  const c = pending.compose ?? {};
  if (c.nombre) {
    const place = resolvePlace(answer, ctx.places) ?? (isAbs(answer) ? answer : null);
    if (!place) return clarify(`No reconozco «${answer.slice(0, 60)}» como carpeta, Señor. ¿Escritorio, Documentos, Descargas…?`, pending);
    params[pending.missing] = win32.join(place, c.nombre);
  } else if (c.dir) {
    params[pending.missing] = isAbs(answer) ? answer : win32.join(c.dir, answer);
  } else {
    params[pending.missing] = answer;
  }
  return decide(pending.action, params, ctx, { source: 'clarify' });
}
