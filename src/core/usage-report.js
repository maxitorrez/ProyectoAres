// Consumo del plan de Claude (2026-11-10): convierte el /usage del Agent SDK y los
// transcripts locales de Claude Code en lo que muestra el panel 📊 de Ares.
// El plan se mide en % (Anthropic no publica el cupo en tokens); los tokens que
// se cuentan acá son los gastados en este equipo.

const HOUR = 3600e3;
const DAY = 24 * HOUR;

const PLANS = { pro: 'Claude Pro', max: 'Claude Max', team: 'Claude Team', enterprise: 'Claude Enterprise' };

const WINDOWS = [
  ['five_hour', 'Sesión (5 h)'],
  ['seven_day', 'Semanal'],
  ['seven_day_opus', 'Semanal · Opus'],
  ['seven_day_sonnet', 'Semanal · Sonnet'],
];

const HABITS = {
  cache_miss: 'Caché desaprovechada',
  long_context: 'Conversaciones largas',
  subagent_heavy: 'Muchos subagentes',
  high_parallel: 'Muchas sesiones a la vez',
  cron: 'Sesiones que quedan corriendo',
  max_effort: 'Esfuerzo máximo',
  workflow: 'Flujos automáticos',
  always_on_context: 'Contexto fijo pesado (CLAUDE.md, skills, MCP)',
  large_tool_results: 'Resultados de herramientas grandes',
};

const TIPS = {
  cache_miss: () => 'No deje pasar mucho tiempo entre mensajes de una misma tarea: la caché vence y se paga todo de nuevo',
  long_context: () => 'Empiece de cero al cambiar de tarea (/clear o ✚ Nueva conversación)',
  subagent_heavy: () => 'Use menos subagentes: cada uno arranca leyendo todo desde cero',
  high_parallel: () => 'Corra menos sesiones a la vez',
  cron: () => 'Cierre las sesiones que ya no usa: algunas quedaron horas corriendo',
  max_effort: () => 'Baje el esfuerzo (/effort) en tareas simples',
  workflow: () => 'Revise los flujos automáticos que corren sin supervisión',
  always_on_context: () => 'Aligere el contexto fijo: vea qué lo llena con /context',
  large_tool_results: () => 'Pida salidas más cortas a las herramientas (filtrar, limitar líneas, Headroom)',
  skill: (n) => (n ? `La skill «${n}» pesa mucho: hágala más liviana o córrala con un modelo más barato` : 'Haga más livianas las skills que más gastan'),
  plugin: (n) => (n ? `Revise el plugin «${n}»: apáguelo en los proyectos que no lo usan` : 'Revise los plugins que más gastan'),
  agent: (n) => (n ? `El agente «${n}» pesa mucho: córralo con un modelo más barato` : 'Use modelos más baratos para los agentes'),
  mcp_server: (n) => (n ? `El servidor MCP «${n}» carga mucho contexto: desactívelo donde no haga falta` : 'Revise los servidores MCP'),
};
const NAMED = { skill: 'skills', plugin: 'plugins', agent: 'agents', mcp_server: 'mcp_servers' };
const SPENDER_KINDS = [['skills', 'Skill'], ['plugins', 'Plugin'], ['agents', 'Agente'], ['mcp_servers', 'MCP']];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pct = (v) => { const n = num(v); return n === null ? null : Math.round(Math.min(100, Math.max(0, n))); };
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function severityFor(used) {
  if (typeof used !== 'number') return 'ok';
  if (used >= 90) return 'high';
  if (used >= 70) return 'warn';
  return 'ok';
}

export function formatDuration(ms) {
  if (!(ms > 0)) return 'ya';
  if (ms < 60e3) return 'menos de 1 min';
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  const m = Math.floor((ms % HOUR) / 60e3);
  if (d) return h ? `${d} d ${h} h` : `${d} d`;
  if (h) return m ? `${h} h ${m} min` : `${h} h`;
  return `${m} min`;
}

export function formatTokens(n) {
  if (!(n > 0)) return '0';
  const fmt = (v, digits) => v.toLocaleString('es-AR', { maximumFractionDigits: digits });
  if (n >= 1e6) return `${fmt(n / 1e6, 2)} M`;
  if (n >= 1e3) return `${fmt(n / 1e3, 1)} k`;
  return String(Math.round(n));
}

function windowView(id, label, raw, now) {
  const used = pct(raw?.utilization);
  const resets = typeof raw?.resets_at === 'string' ? Date.parse(raw.resets_at) : NaN;
  return {
    id, label, used,
    left: used === null ? null : 100 - used,
    severity: severityFor(used),
    resetsAt: Number.isNaN(resets) ? null : new Date(resets).toISOString(),
    resetsIn: Number.isNaN(resets) ? null : formatDuration(resets - now),
  };
}

function periodView(raw) {
  const p = isObj(raw) ? raw : {};
  const spenders = SPENDER_KINDS.flatMap(([field, kind]) => arr(p[field])
    .filter((s) => typeof s?.name === 'string' && num(s.pct) !== null)
    .map((s) => ({ kind, name: s.name, pct: pct(s.pct) })))
    .sort((a, b) => b.pct - a.pct);
  const habits = arr(p.behaviors)
    .filter((b) => typeof b?.key === 'string' && num(b.pct) !== null)
    .map((b) => ({ key: b.key, label: own(HABITS, b.key) ? HABITS[b.key] : b.key, pct: pct(b.pct) }))
    .sort((a, b) => b.pct - a.pct);
  return { requests: num(p.request_count) ?? 0, sessions: num(p.session_count) ?? 0, spenders, habits };
}

function tipsFrom(behaviors) {
  const out = [];
  const seen = new Set();
  for (const period of ['day', 'week']) {
    const p = isObj(behaviors?.[period]) ? behaviors[period] : {};
    for (const r of arr(p.recommendations)) {
      if (typeof r?.key !== 'string') continue;
      let title;
      if (own(TIPS, r.key)) {
        const top = own(NAMED, r.key) ? arr(p[NAMED[r.key]])[0]?.name : undefined;
        title = TIPS[r.key](typeof top === 'string' ? top : undefined);
      } else {
        title = typeof r.title === 'string' ? r.title : r.key;
      }
      if (seen.has(title)) continue;
      seen.add(title);
      out.push({ key: r.key, title, pct: pct(r.pct) ?? 0, period: period === 'day' ? 'hoy' : 'semana' });
    }
  }
  return out.sort((a, b) => b.pct - a.pct);
}

/** Respuesta de `usage_EXPERIMENTAL…()` → vista del panel. Nunca lanza. */
export function buildUsageView(resp, now = Date.now()) {
  const r = isObj(resp) ? resp : {};
  const limits = isObj(r.rate_limits) ? r.rate_limits : null;
  const view = {
    available: Boolean(r.rate_limits_available && limits),
    plan: own(PLANS, String(r.subscription_type)) ? PLANS[r.subscription_type] : (typeof r.subscription_type === 'string' ? r.subscription_type : null),
    reason: null,
    windows: [],
    sources: [],
    day: periodView(r.behaviors?.day),
    week: periodView(r.behaviors?.week),
    tips: tipsFrom(isObj(r.behaviors) ? r.behaviors : {}),
  };
  if (!view.available) {
    view.reason = 'Esta cuenta no tiene límites de plan de claude.ai (API key u otro proveedor), o no se pudieron leer.';
    return view;
  }
  for (const [id, label] of WINDOWS) {
    if (isObj(limits[id])) view.windows.push(windowView(id, label, limits[id], now));
  }
  for (const m of arr(limits.model_scoped)) {
    if (typeof m?.display_name === 'string') view.windows.push(windowView(`model:${m.display_name}`, `Semanal · ${m.display_name}`, m, now));
  }
  view.sources = arr(limits.seven_day_breakdown?.rows)
    .filter((row) => typeof row?.display_name === 'string' && pct(row.percent) > 0)
    .map((row) => ({ label: row.display_name, pct: pct(row.percent) }));
  return view;
}

/* ---------- Transcripts locales ---------- */
const emptyBucket = () => ({ input: 0, output: 0, cacheWrite: 0, cacheRead: 0, requests: 0, total: 0 });
const count = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const baseName = (p) => (typeof p === 'string' && p ? p.split(/[\\/]/).filter(Boolean).pop() ?? '?' : '?');
const family = (model) => {
  const m = /claude-(opus|sonnet|haiku|fable)/i.exec(String(model));
  return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : null;
};

/** Suma los tokens de los mensajes del asistente: últimas 5 h, últimos 7 días, por proyecto y modelo (7 d). */
export function tallyTranscriptLines(lines, now = Date.now()) {
  const fiveHour = emptyBucket();
  const week = emptyBucket();
  const projects = new Map();
  const models = new Map();
  const seen = new Set();
  for (const line of lines) {
    if (typeof line !== 'string' || !line.includes('"usage"')) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    const u = o?.message?.usage;
    if (o?.type !== 'assistant' || !isObj(u)) continue;
    const ts = Date.parse(o.timestamp);
    if (Number.isNaN(ts) || ts > now + HOUR || now - ts > 7 * DAY) continue;
    if (o.message.id) {
      const key = `${o.message.id}|${o.requestId ?? ''}`;
      if (seen.has(key)) continue; // el transcript repite el mensaje por cada bloque de contenido
      seen.add(key);
    }
    const t = {
      input: count(u.input_tokens), output: count(u.output_tokens),
      cacheWrite: count(u.cache_creation_input_tokens), cacheRead: count(u.cache_read_input_tokens),
    };
    const total = t.input + t.output + t.cacheWrite + t.cacheRead;
    const add = (b) => {
      b.input += t.input; b.output += t.output; b.cacheWrite += t.cacheWrite; b.cacheRead += t.cacheRead;
      b.requests += 1; b.total += total;
    };
    add(week);
    if (now - ts <= 5 * HOUR) add(fiveHour);
    const name = baseName(o.cwd);
    const p = projects.get(name) ?? { name, total: 0, requests: 0 };
    p.total += total; p.requests += 1;
    projects.set(name, p);
    const fam = family(o.message.model);
    if (fam && total > 0) models.set(fam, (models.get(fam) ?? 0) + total);
  }
  return {
    fiveHour, week,
    projects: [...projects.values()].sort((a, b) => b.total - a.total),
    models: [...models].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total),
  };
}
