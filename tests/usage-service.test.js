import { describe, it, expect, vi } from 'vitest';
import { createUsageService } from '../src/main/usage.js';

const NOW = Date.parse('2026-11-10T20:30:00Z');
const PLAN = {
  subscription_type: 'pro', rate_limits_available: true,
  rate_limits: { five_hour: { utilization: 11, resets_at: '2026-11-11T00:50:00Z' }, seven_day: { utilization: 43, resets_at: '2026-11-12T13:00:00Z' } },
  behaviors: null,
};

/** SDK falso: query() con un prompt que nunca entrega mensajes; expone el método experimental. */
function fakeSdk({ usage = async () => PLAN } = {}) {
  const calls = [];
  const queryFn = vi.fn(({ prompt, options }) => {
    const q = {
      usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: vi.fn(usage),
      close: vi.fn(),
    };
    calls.push({ prompt, options, q });
    return q;
  });
  queryFn.calls = calls;
  return queryFn;
}

const setup = (extra = {}) => {
  let now = NOW;
  const queryFn = extra.queryFn ?? fakeSdk();
  const readLines = extra.readLines ?? vi.fn(async () => []);
  const svc = createUsageService({ queryFn, getCwd: () => 'C:/p', readLines, now: () => now, ttlMs: 60_000, timeoutMs: 200, ...extra });
  return { svc, queryFn, readLines, advance: (ms) => { now += ms; } };
};

describe('usage-service', () => {
  it('US-01 pide /usage sin mandar ningún mensaje al modelo y cierra la consulta', async () => {
    const { svc, queryFn } = setup();
    const v = await svc.get();
    const { prompt, options, q } = queryFn.calls[0];
    expect(typeof prompt[Symbol.asyncIterator]).toBe('function'); // modo streaming: sin turno
    expect(options.cwd).toBe('C:/p');
    expect(q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET).toHaveBeenCalledWith({ skipBehaviors: false });
    expect(q.close).toHaveBeenCalled();
    expect(v.windows[0]).toMatchObject({ id: 'five_hour', used: 11 });
    expect(v.updatedAt).toBe(NOW);
  });

  it('US-02 el prompt no entrega ningún mensaje aunque se lo itere', async () => {
    const { svc, queryFn } = setup();
    await svc.get();
    const it = queryFn.calls[0].prompt[Symbol.asyncIterator]();
    expect(await it.next()).toEqual({ value: undefined, done: true }); // liberado tras cerrar
  });

  it('US-03 cachea 60 s; force o vencimiento vuelven a consultar', async () => {
    const { svc, queryFn, advance } = setup();
    await svc.get();
    await svc.get();
    expect(queryFn).toHaveBeenCalledTimes(1);
    await svc.get({ force: true });
    expect(queryFn).toHaveBeenCalledTimes(2);
    advance(61_000);
    await svc.get();
    expect(queryFn).toHaveBeenCalledTimes(3);
  });

  it('US-04 pedidos simultáneos comparten una sola consulta', async () => {
    const { svc, queryFn } = setup();
    const [a, b] = await Promise.all([svc.get(), svc.get()]);
    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });

  it('US-05 si el SDK falla, devuelve error legible, cierra y no cachea el fallo', async () => {
    const queryFn = fakeSdk({ usage: async () => { throw new Error('sin red'); } });
    const { svc } = setup({ queryFn });
    const v = await svc.get();
    expect(v.available).toBe(false);
    expect(v.error).toMatch(/sin red/);
    expect(queryFn.calls[0].q.close).toHaveBeenCalled();
    await svc.get();
    expect(queryFn).toHaveBeenCalledTimes(2);
  });

  it('US-06 si el SDK no tiene el método (API experimental retirada), lo dice', async () => {
    const queryFn = vi.fn(() => ({ close: vi.fn() }));
    const { svc } = setup({ queryFn });
    const v = await svc.get();
    expect(v.available).toBe(false);
    expect(v.error).toMatch(/SDK/);
  });

  it('US-07 se corta por tiempo si el SDK no responde', async () => {
    const queryFn = fakeSdk({ usage: () => new Promise(() => {}) });
    const { svc } = setup({ queryFn });
    const v = await svc.get();
    expect(v.error).toMatch(/tiempo/i);
    expect(queryFn.calls[0].q.close).toHaveBeenCalled();
  });

  it('US-08 agrega los tokens de los transcripts; si leerlos falla, el plan igual se muestra', async () => {
    const line = JSON.stringify({ type: 'assistant', timestamp: '2026-11-10T19:00:00Z', cwd: 'C:\\x\\Ares', requestId: 'r', message: { id: 'm', usage: { output_tokens: 7 } } });
    const ok = setup({ readLines: async (since) => { expect(since).toBe(NOW - 7 * 24 * 3600e3); return [line]; } });
    expect((await ok.svc.get()).tokens.week.output).toBe(7);

    const bad = setup({ readLines: async () => { throw new Error('EACCES'); } });
    const v = await bad.svc.get();
    expect(v.windows[0].used).toBe(11);
    expect(v.tokens).toBeNull();
  });
});
