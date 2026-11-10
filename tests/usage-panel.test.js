import { describe, it, expect } from 'vitest';
import { renderUsagePanel, limitNotice } from '../src/core/usage-panel.js';
import { buildUsageView } from '../src/core/usage-report.js';

const NOW = Date.parse('2026-11-10T20:30:00Z');
const view = (patch = {}) => ({
  ...buildUsageView({
    subscription_type: 'pro', rate_limits_available: true,
    rate_limits: {
      five_hour: { utilization: 11, resets_at: '2026-11-11T00:50:00Z' },
      seven_day: { utilization: 92, resets_at: '2026-11-12T13:00:00Z' },
      seven_day_breakdown: { rows: [{ display_name: 'Claude Code', percent: 100 }] },
    },
    behaviors: {
      week: {
        request_count: 10, session_count: 2, behaviors: [{ key: 'long_context', pct: 69 }],
        skills: [{ name: '<img src=x onerror=alert(1)>', pct: 50 }],
        recommendations: [{ key: 'long_context', pct: 69, title: 'x' }],
      },
    },
  }, NOW),
  tokens: {
    fiveHour: { input: 1, output: 2, cacheWrite: 3, cacheRead: 4, requests: 1, total: 10 },
    week: { input: 10, output: 2000, cacheWrite: 40000, cacheRead: 1_200_000, requests: 9, total: 1_242_010 },
    projects: [{ name: '<b>Proy</b>', total: 1_242_010, requests: 9 }],
    models: [{ name: 'Opus', total: 1_242_010 }],
  },
  updatedAt: NOW,
  ...patch,
});

describe('usage-panel (UI del consumo)', () => {
  it('UP-01 barras con usado, restante, renovación y severidad', () => {
    const html = renderUsagePanel(view());
    expect(html).toMatch(/Sesión \(5 h\)/);
    expect(html).toMatch(/quedan <b>89 %<\/b>/);
    expect(html).toMatch(/se renueva en 4 h 20 min/);
    expect(html).toMatch(/data-sev="high" data-w="92"/);
    expect(html).not.toMatch(/style=/); // la CSP (style-src 'self') bloquea estilos en línea
  });

  it('UP-02 escapa nombres de skills y proyectos (vienen de archivos locales)', () => {
    const html = renderUsagePanel(view());
    expect(html).not.toMatch(/<img|<b>Proy/);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;b&gt;Proy&lt;/b&gt;');
  });

  it('UP-03 tokens del equipo, en qué se gasta y consejos', () => {
    const html = renderUsagePanel(view());
    expect(html).toMatch(/1,24 M/);
    expect(html).toMatch(/Claude Code/);
    expect(html).toMatch(/Conversaciones largas/);
    expect(html).toMatch(/\/clear/);
  });

  it('UP-04 sin plan o con error, lo explica y conserva los tokens locales', () => {
    const html = renderUsagePanel({ ...buildUsageView(null, NOW), error: 'Se agotó el <tiempo>', tokens: view().tokens, updatedAt: NOW });
    expect(html).toMatch(/Se agotó el &lt;tiempo&gt;/);
    expect(html).toMatch(/1,24 M/);
  });

  it('UP-05 vista nula no lanza', () => {
    expect(() => renderUsagePanel(null)).not.toThrow();
  });

  it('UP-06 aviso de límite: solo en advertencia o rechazo, con % y ventana', () => {
    expect(limitNotice({ status: 'allowed', type: 'five_hour', utilization: 0.3 })).toBeNull();
    expect(limitNotice({ status: 'allowed_warning', type: 'five_hour', utilization: 0.82 }))
      .toBe('Señor, ya usamos el 82 % de la sesión de 5 horas.');
    expect(limitNotice({ status: 'rejected', type: 'seven_day', resetsAt: NOW / 1000 + 3600 }, NOW))
      .toBe('Señor, se agotó el límite semanal. Se renueva en 1 h.');
    expect(limitNotice({ status: 'allowed_warning', type: 'seven_day', utilization: 91 }))
      .toBe('Señor, ya usamos el 91 % del límite semanal.');
    expect(limitNotice({ status: 'allowed_warning', type: 'overage' })).toBe('Señor, nos acercamos al tope del crédito extra.');
    expect(limitNotice(null)).toBeNull();
  });
});
