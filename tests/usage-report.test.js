import { describe, it, expect } from 'vitest';
import {
  buildUsageView, tallyTranscriptLines, formatTokens, formatDuration, severityFor,
} from '../src/core/usage-report.js';

// Requisito (2026-11-10): panel de consumo del plan — cuánto se usó, cuánto queda,
// en qué se gasta y cómo optimizar. Fuente: /usage del Claude Agent SDK (experimental)
// + transcripts locales de Claude Code (~/.claude/projects/**/*.jsonl).

const NOW = Date.parse('2026-11-10T20:30:00Z');

/** Respuesta real recortada del SDK (sondeo 2026-11-10, plan Pro). */
const sdkResponse = () => ({
  session: { total_cost_usd: 0, model_usage: {} },
  subscription_type: 'pro',
  rate_limits_available: true,
  rate_limits: {
    five_hour: { utilization: 11, resets_at: '2026-11-11T00:50:00.666457+00:00' },
    seven_day: { utilization: 43, resets_at: '2026-11-12T13:00:00.666479+00:00' },
    seven_day_opus: null,
    model_scoped: [{ display_name: 'Fable', utilization: 0, resets_at: '2026-11-12T13:00:00+00:00' }],
    seven_day_breakdown: {
      rows: [
        { key: 'claude_code', display_name: 'Claude Code', percent: 100 },
        { key: 'chat', display_name: 'Chats', percent: 0 },
      ],
    },
  },
  behaviors: {
    day: {
      request_count: 29, session_count: 4,
      behaviors: [{ key: 'always_on_context', pct: 67, count: 28 }],
      recommendations: [
        { key: 'always_on_context', pct: 67, title: 'See what fills your context', detail: 'run /context' },
        { key: 'skill', pct: 60, title: 'Run /task-observer:task-observer on a cheaper model' },
      ],
      agents: [], skills: [{ name: 'task-observer:task-observer', pct: 60 }],
      plugins: [{ name: 'task-observer', pct: 60 }], mcp_servers: [],
    },
    week: {
      request_count: 1127, session_count: 76,
      behaviors: [
        { key: 'long_context', pct: 69, count: 507 },
        { key: 'cron', pct: 38, count: 1 },
        { key: 'misterio_nuevo', pct: 5, count: 3 },
      ],
      recommendations: [
        { key: 'long_context', pct: 69, title: 'Start fresh when you switch tasks', detail: 'run /clear' },
        { key: 'skill', pct: 17, title: 'Run /tdd-testing-validation on a cheaper model' },
        { key: 'clave_desconocida', pct: 4, title: 'Do something new', detail: 'x' },
      ],
      agents: [], skills: [{ name: 'tdd-testing-validation', pct: 17 }, { name: 'task-observer:task-observer', pct: 9 }],
      plugins: [{ name: 'task-observer', pct: 9 }], mcp_servers: [],
    },
  },
});

describe('usage-report: vista del plan', () => {
  it('UR-01 ventanas 5 h y semanal: usado, restante, renovación y severidad', () => {
    const v = buildUsageView(sdkResponse(), NOW);
    expect(v.available).toBe(true);
    expect(v.plan).toBe('Claude Pro');
    expect(v.windows.map((w) => w.id)).toEqual(['five_hour', 'seven_day', 'model:Fable']);
    const [s, w] = v.windows;
    expect(s).toMatchObject({ label: 'Sesión (5 h)', used: 11, left: 89, severity: 'ok', resetsIn: '4 h 20 min' });
    expect(w).toMatchObject({ label: 'Semanal', used: 43, left: 57, resetsIn: '1 d 16 h' });
    expect(v.windows[2]).toMatchObject({ label: 'Semanal · Fable', used: 0, left: 100 });
  });

  it('UR-02 sin límites de plan (API key / 3P): no disponible, sin ventanas ni error', () => {
    const v = buildUsageView({ subscription_type: null, rate_limits_available: false, rate_limits: null, behaviors: null }, NOW);
    expect(v.available).toBe(false);
    expect(v.windows).toEqual([]);
    expect(v.reason).toMatch(/plan/i);
  });

  it('UR-03 respuesta vacía o rota no lanza: queda no disponible', () => {
    for (const bad of [null, undefined, 'x', 42, { rate_limits_available: true, rate_limits: 'roto' }]) {
      const v = buildUsageView(bad, NOW);
      expect(v.windows).toEqual([]);
      expect(Array.isArray(v.tips)).toBe(true);
    }
  });

  it('UR-04 utilización fuera de rango o nula se acota a 0..100 y sin fecha no hay renovación', () => {
    const r = sdkResponse();
    r.rate_limits.five_hour = { utilization: 140, resets_at: null };
    r.rate_limits.seven_day = { utilization: null, resets_at: 'no-es-fecha' };
    const [s, w] = buildUsageView(r, NOW).windows;
    expect(s).toMatchObject({ used: 100, left: 0, severity: 'high', resetsIn: null });
    expect(w).toMatchObject({ used: null, left: null, resetsIn: null });
  });

  it('UR-05 en qué se gasta: origen (Claude Code / chats) y skills/plugins de la semana', () => {
    const v = buildUsageView(sdkResponse(), NOW);
    expect(v.sources).toEqual([{ label: 'Claude Code', pct: 100 }]); // los 0 % no se listan
    expect(v.week.requests).toBe(1127);
    expect(v.week.sessions).toBe(76);
    expect(v.week.spenders).toEqual([
      { kind: 'Skill', name: 'tdd-testing-validation', pct: 17 },
      { kind: 'Skill', name: 'task-observer:task-observer', pct: 9 },
      { kind: 'Plugin', name: 'task-observer', pct: 9 },
    ]);
    expect(v.day.spenders[0]).toEqual({ kind: 'Skill', name: 'task-observer:task-observer', pct: 60 });
  });

  it('UR-06 hábitos traducidos al español; una clave nueva conserva su nombre', () => {
    const v = buildUsageView(sdkResponse(), NOW);
    expect(v.week.habits[0]).toEqual({ key: 'long_context', label: 'Conversaciones largas', pct: 69 });
    expect(v.week.habits.find((h) => h.key === 'misterio_nuevo').label).toBe('misterio_nuevo');
  });

  it('UR-07 consejos en español, de mayor a menor peso, sin duplicar entre día y semana', () => {
    const v = buildUsageView(sdkResponse(), NOW);
    const titles = v.tips.map((t) => t.title);
    expect(v.tips[0]).toMatchObject({ key: 'long_context', pct: 69 });
    expect(titles[0]).toMatch(/\/clear/);
    expect(titles.some((t) => /contexto/i.test(t) && /\/context/.test(t))).toBe(true);
    // skill: nombra la skill concreta (día: task-observer 60 %, semana: tdd 17 %)
    expect(titles.some((t) => t.includes('task-observer:task-observer') && /modelo más barato/.test(t))).toBe(true);
    expect(titles.some((t) => t.includes('tdd-testing-validation'))).toBe(true);
    // clave desconocida: título original del SDK
    expect(titles).toContain('Do something new');
    const pcts = v.tips.map((t) => t.pct);
    expect([...pcts].sort((a, b) => b - a)).toEqual(pcts);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('UR-08 nombres de la respuesta no se interpretan: el texto llega tal cual para escaparse en la UI', () => {
    const r = sdkResponse();
    r.behaviors.week.skills = [{ name: '<img src=x onerror=alert(1)>', pct: 50 }];
    const v = buildUsageView(r, NOW);
    expect(v.week.spenders[0].name).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('usage-report: tokens de los transcripts locales', () => {
  const line = (o) => JSON.stringify(o);
  const msg = ({ id, req, ts, cwd = 'C:\\x\\ProyectoAres', model = 'claude-opus-5-5', u }) => line({
    type: 'assistant', timestamp: ts, cwd, requestId: req,
    message: { id, model, usage: { input_tokens: u[0], output_tokens: u[1], cache_creation_input_tokens: u[2], cache_read_input_tokens: u[3] } },
  });

  it('UR-09 suma por ventana (5 h / 7 d) y por proyecto, deduplicando líneas repetidas', () => {
    const lines = [
      msg({ id: 'm1', req: 'r1', ts: '2026-11-10T19:00:00Z', u: [2, 700, 37000, 0] }),
      msg({ id: 'm1', req: 'r1', ts: '2026-11-10T19:00:00Z', u: [2, 700, 37000, 0] }), // repetida
      msg({ id: 'm2', req: 'r2', ts: '2026-11-08T10:00:00Z', cwd: 'C:\\x\\StorScrap', u: [10, 100, 0, 5000] }),
      msg({ id: 'm3', req: 'r3', ts: '2026-11-01T10:00:00Z', u: [999, 999, 999, 999] }), // fuera de los 7 días
    ];
    const t = tallyTranscriptLines(lines, NOW);
    expect(t.fiveHour).toMatchObject({ input: 2, output: 700, cacheWrite: 37000, cacheRead: 0, requests: 1 });
    expect(t.week).toMatchObject({ input: 12, output: 800, cacheWrite: 37000, cacheRead: 5000, requests: 2, total: 42812 });
    expect(t.projects).toEqual([
      { name: 'ProyectoAres', total: 37702, requests: 1 },
      { name: 'StorScrap', total: 5110, requests: 1 },
    ]);
  });

  it('UR-10 tolera líneas rotas, sin usage, de otro tipo o con números inválidos', () => {
    const lines = [
      '{roto', '', line({ type: 'user', timestamp: '2026-11-10T19:00:00Z' }),
      line({ type: 'assistant', timestamp: '2026-11-10T19:00:00Z', message: { id: 'z' } }),
      msg({ id: 'm9', req: 'r9', ts: '2026-11-10T19:00:00Z', u: [-5, 'x', null, 3] }),
    ];
    const t = tallyTranscriptLines(lines, NOW);
    expect(t.week).toMatchObject({ input: 0, output: 0, cacheWrite: 0, cacheRead: 3, requests: 1 });
  });

  it('UR-11 sin id de mensaje cuenta cada línea (no hay con qué deduplicar)', () => {
    const l = line({ type: 'assistant', timestamp: '2026-11-10T19:00:00Z', message: { usage: { output_tokens: 5 } } });
    expect(tallyTranscriptLines([l, l], NOW).week.output).toBe(10);
  });

  it('UR-12 los modelos se agrupan por familia legible', () => {
    const lines = [
      msg({ id: 'a', req: 'a', ts: '2026-11-10T19:00:00Z', model: 'claude-opus-5-5', u: [0, 100, 0, 0] }),
      msg({ id: 'b', req: 'b', ts: '2026-11-10T19:00:00Z', model: 'claude-haiku-5-5', u: [0, 50, 0, 0] }),
      msg({ id: 'c', req: 'c', ts: '2026-11-10T19:00:00Z', model: '<synthetic>', u: [0, 0, 0, 0] }),
    ];
    expect(tallyTranscriptLines(lines, NOW).models).toEqual([
      { name: 'Opus', total: 100 }, { name: 'Haiku', total: 50 },
    ]);
  });
});

describe('usage-report: formatos', () => {
  it('UR-13 formatTokens abrevia en es-AR', () => {
    expect(formatTokens(0)).toBe('0');
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(35_400)).toBe('35,4 k');
    expect(formatTokens(1_250_000)).toBe('1,25 M');
    expect(formatTokens(NaN)).toBe('0');
  });

  it('UR-14 formatDuration y severityFor', () => {
    expect(formatDuration(45 * 60e3)).toBe('45 min');
    expect(formatDuration(30e3)).toBe('menos de 1 min');
    expect(formatDuration(-5)).toBe('ya');
    expect(formatDuration(26 * 3600e3)).toBe('1 d 2 h');
    expect([severityFor(69), severityFor(70), severityFor(89), severityFor(90), severityFor(null)])
      .toEqual(['ok', 'warn', 'warn', 'high', 'ok']);
  });
});
