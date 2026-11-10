// HTML del panel 📊 (consumo del plan). Todo texto que viene de la respuesta del SDK
// o de los transcripts pasa por escapeHtml: nombres de skills y carpetas son datos.
import { escapeHtml } from './markdown.js';
import { formatTokens, formatDuration } from './usage-report.js';

const e = (v) => escapeHtml(String(v ?? ''));
const LIMIT_NAMES = {
  five_hour: 'la sesión de 5 horas', seven_day: 'el límite semanal',
  seven_day_opus: 'el límite semanal de Opus', seven_day_sonnet: 'el límite semanal de Sonnet',
  overage: 'el crédito extra',
};

function bar(w) {
  const used = w.used ?? 0;
  const info = w.used === null
    ? 'sin dato'
    : `usado ${w.used} % · quedan <b>${w.left} %</b>${w.resetsIn ? ` · se renueva en ${e(w.resetsIn)}` : ''}`;
  return `<div class="u-win">
  <div class="u-win-head"><span>${e(w.label)}</span><span class="u-muted">${info}</span></div>
  <div class="u-bar"><div class="u-fill" data-sev="${e(w.severity)}" data-w="${used}"></div></div>
</div>`;
}

const row = (label, value) => `<li><span>${label}</span><span class="u-muted">${value}</span></li>`;

function tokensBlock(t) {
  if (!t) return '<div class="u-note">No se pudieron leer los registros locales de Claude Code.</div>';
  const w = t.week;
  const projects = t.projects.slice(0, 4).map((p) => row(e(p.name), `${formatTokens(p.total)} · ${p.requests} pedidos`)).join('');
  const models = t.models.map((m) => `${e(m.name)} ${formatTokens(m.total)}`).join(' · ');
  return `<div class="w-label">Tokens gastados en este equipo</div>
<ul class="u-list">
  ${row('Últimas 5 h', `${formatTokens(t.fiveHour.total)} · ${t.fiveHour.requests} pedidos`)}
  ${row('Últimos 7 días', `${formatTokens(w.total)} · ${w.requests} pedidos`)}
  ${row('&nbsp;&nbsp;entrada / salida', `${formatTokens(w.input)} / ${formatTokens(w.output)}`)}
  ${row('&nbsp;&nbsp;caché: escrita / leída', `${formatTokens(w.cacheWrite)} / ${formatTokens(w.cacheRead)}`)}
</ul>
${models ? `<div class="u-note">Por modelo (7 d): ${models}</div>` : ''}
${projects ? `<div class="w-label">Por proyecto (7 días)</div><ul class="u-list">${projects}</ul>` : ''}`;
}

function spendBlock(v) {
  const items = [
    ...v.sources.map((s) => row(e(s.label), `${s.pct} %`)),
    ...v.week.spenders.slice(0, 5).map((s) => row(`${e(s.kind)} · ${e(s.name)}`, `${s.pct} %`)),
    ...v.week.habits.slice(0, 4).map((h) => row(e(h.label), `${h.pct} %`)),
  ];
  if (!items.length) return '';
  return `<div class="w-label">En qué se gasta (7 días${v.week.requests ? `, ${v.week.requests} pedidos` : ''})</div>
<ul class="u-list">${items.join('')}</ul>
<div class="u-note">Los rubros se superponen: no suman 100 %.</div>`;
}

function tipsBlock(v) {
  if (!v.tips.length) return '';
  const items = v.tips.slice(0, 5).map((t) => `<li><span>${e(t.title)}</span><span class="u-muted">${t.pct} %</span></li>`).join('');
  return `<div class="w-label">Cómo optimizar</div><ul class="u-list u-tips">${items}</ul>`;
}

export function renderUsagePanel(view) {
  if (!view || typeof view !== 'object') return '<div class="u-note">Sin datos.</div>';
  const parts = [];
  if (view.error) parts.push(`<div class="u-note u-err">⚠️ ${e(view.error)}</div>`);
  else if (!view.available) parts.push(`<div class="u-note">${e(view.reason)}</div>`);
  parts.push(...(view.windows ?? []).map(bar));
  if (view.available) parts.push('<div class="u-note">El plan se mide en % de uso: Anthropic no publica el cupo en tokens.</div>');
  if (view.week) parts.push(spendBlock(view), tipsBlock(view));
  parts.push(tokensBlock(view.tokens));
  return parts.filter(Boolean).join('\n');
}

/** Frase para avisar (burbuja y voz) cuando el SDK informa que nos acercamos al límite. */
export function limitNotice(info, now = Date.now()) {
  if (!info || (info.status !== 'allowed_warning' && info.status !== 'rejected')) return null;
  const name = LIMIT_NAMES[info.type] ?? 'el límite del plan';
  if (info.status === 'rejected') {
    const when = typeof info.resetsAt === 'number' ? ` Se renueva en ${formatDuration(info.resetsAt * 1000 - now)}.` : '';
    return `Señor, se agotó ${name}.${when}`;
  }
  const of = name.startsWith('el ') ? `del ${name.slice(3)}` : `de ${name}`;
  const u = info.utilization;
  if (typeof u !== 'number' || !Number.isFinite(u)) return `Señor, nos acercamos al tope ${of}.`;
  // El SDK no documenta la escala del evento: 0–1 o 0–100.
  return `Señor, ya usamos el ${Math.round(u <= 1 ? u * 100 : u)} % ${of}.`;
}
