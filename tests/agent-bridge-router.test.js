import { describe, it, expect, vi } from 'vitest';
import { createAgentBridge } from '../src/main/agent-bridge.js';

// Puente con Task Router (2026-11-15): acción local, aclaración, motivo, charla o Claude.
const claudeOk = () => {
  const calls = [];
  const fn = (args) => {
    calls.push(args);
    return (async function* gen() {
      yield { type: 'result', subtype: 'success', result: 'Hecho por Claude', usage: { input_tokens: 1, output_tokens: 1 } };
    })();
  };
  fn.calls = calls;
  return fn;
};

function setup({ decision, fill, runResult, mode = 'auto', now, shared, run } = {}) {
  const events = [];
  const queryFn = claudeOk();
  const localChat = { model: 'gemma4:e2b', reply: vi.fn(async () => 'Hola, Señor.'), reset: vi.fn(), remember: vi.fn() };
  const route = vi.fn(async () => (typeof decision === 'function' ? decision() : decision));
  const runner = { run: run ?? vi.fn(async () => runResult ?? { ok: true, verified: true, text: 'Abrí Calculadora.' }) };
  const bridge = createAgentBridge({
    queryFn, emit: (type, payload) => events.push({ type, payload }), getCwd: () => 'C:/p',
    localChat, getChatMode: () => mode,
    router: { route, fill: fill ?? vi.fn(() => null) }, runner,
    ...(now ? { now } : {}),
    ...(shared ? { shared } : {}),
  });
  const of = (t) => events.filter((e) => e.type === t).map((e) => e.payload);
  return { bridge, events, of, queryFn, localChat, route, runner };
}

describe('agent-bridge + Task Router', () => {
  it('ABR-01 acción: la ejecuta el runner, sin Claude ni tokens del plan', async () => {
    const { bridge, of, queryFn, runner } = setup({ decision: { kind: 'action', action: 'abrir_app', params: { nombre: 'calculadora' }, source: 'rules' } });
    expect(await bridge.send('abrime la calculadora')).toMatchObject({ ok: true, route: 'action', action: 'abrir_app' });
    expect(runner.run).toHaveBeenCalledWith('abrir_app', { nombre: 'calculadora' }, expect.objectContaining({ actionId: expect.any(String) }));
    expect(queryFn.calls).toHaveLength(0);
    expect(of('activity')[0]).toMatchObject({ toolName: 'abrir_app' });
    expect(of('text')[0]).toMatch(/^✅ Abrí Calculadora\./);
    expect(of('spent')[0]).toMatchObject({ total: 0, local: true });
    expect(of('done')[0]).toMatchObject({ isError: false });
  });

  it('ABR-02 acción fallida o sin verificar: ⚠️ y estado de error; rechazada: sin ⚠️', async () => {
    const a = setup({ decision: { kind: 'action', action: 'copiar', params: {} }, runResult: { ok: false, verified: false, text: 'No pude confirmar la copia.' } });
    await a.bridge.send('x');
    expect(a.of('text')[0]).toBe('⚠️ No pude confirmar la copia.');
    expect(a.of('state')).toContain('error');
    const b = setup({ decision: { kind: 'action', action: 'borrar', params: {} }, runResult: { ok: false, rejected: true, text: 'No lo hice: no fue aprobado.' } });
    await b.bridge.send('x');
    expect(b.of('text')[0]).toBe('No lo hice: no fue aprobado.');
  });

  it('ABR-03 aclaración: pregunta, y la respuesta siguiente completa el pedido', async () => {
    const fill = vi.fn(() => ({ kind: 'action', action: 'crear_carpeta', params: { ruta: 'C:\\E\\Fotos' }, source: 'clarify' }));
    const { bridge, of, runner, route } = setup({ decision: { kind: 'clarify', question: '¿Dónde creo la carpeta «Fotos», Señor?', pending: { action: 'crear_carpeta', params: {}, missing: 'ruta' } }, fill });
    await bridge.send('creá una carpeta Fotos');
    expect(of('text')[0]).toBe('¿Dónde creo la carpeta «Fotos», Señor?');
    await bridge.send('en el escritorio');
    expect(fill).toHaveBeenCalledWith({ action: 'crear_carpeta', params: {}, missing: 'ruta' }, 'en el escritorio');
    expect(runner.run).toHaveBeenCalledWith('crear_carpeta', { ruta: 'C:\\E\\Fotos' }, expect.any(Object));
    expect(route).toHaveBeenCalledTimes(1); // la respuesta no se volvió a clasificar
  });

  it('ABR-04 lo pendiente vence a los 2 minutos y no se usa', async () => {
    let t = 0;
    const fill = vi.fn(() => ({ kind: 'action', action: 'x', params: {} }));
    const { bridge, route } = setup({ decision: { kind: 'clarify', question: '¿?', pending: { action: 'musica', params: {}, missing: 'consulta' } }, fill, now: () => t });
    await bridge.send('poneme música');
    t += 121_000;
    await bridge.send('Queen');
    expect(fill).not.toHaveBeenCalled();
    expect(route).toHaveBeenCalledTimes(2);
  });

  it('ABR-05 si la respuesta no completa lo pendiente (fill → null), se clasifica como pedido nuevo', async () => {
    const { bridge, route } = setup({ decision: { kind: 'clarify', question: '¿?', pending: { action: 'musica', params: {}, missing: 'consulta' } }, fill: vi.fn(() => null) });
    await bridge.send('a');
    await bridge.send('b');
    expect(route).toHaveBeenCalledTimes(2);
  });

  it('ABR-06 claude → Claude; chat → modelo local; invalid → motivo; local-only → aviso', async () => {
    const c = setup({ decision: { kind: 'claude' } });
    expect(await c.bridge.send('refactorizá')).toMatchObject({ route: 'claude' });
    expect(c.queryFn.calls[0].prompt).toBe('refactorizá');
    const h = setup({ decision: { kind: 'chat' } });
    expect(await h.bridge.send('hola')).toMatchObject({ route: 'local' });
    expect(h.localChat.reply).toHaveBeenCalled();
    const i = setup({ decision: { kind: 'invalid', action: 'borrar', reason: 'No se opera sobre una carpeta principal entera.' } });
    await i.bridge.send('borrá descargas');
    expect(i.of('text')[0]).toBe('⚠️ No se opera sobre una carpeta principal entera.');
    expect(i.runner.run).not.toHaveBeenCalled();
    const l = setup({ decision: { kind: 'local-only' }, mode: 'local' });
    await l.bridge.send('refactorizá');
    expect(l.of('text')[0]).toMatch(/modo Local/);
    expect(l.queryFn.calls).toHaveLength(0);
  });

  it('ABR-07 las acciones rápidas van directo a Claude, sin router', async () => {
    const { bridge, route, queryFn } = setup({ decision: { kind: 'action', action: 'x', params: {} } });
    await bridge.send('Revisá esto', { action: 'review' });
    expect(route).not.toHaveBeenCalled();
    expect(queryFn.calls).toHaveLength(1);
  });

  it('ABR-08 si el router falla, sigue Claude', async () => {
    const { bridge, queryFn } = setup({ decision: () => { throw new Error('boom'); } });
    expect(await bridge.send('x')).toMatchObject({ route: 'claude' });
    expect(queryFn.calls).toHaveLength(1);
  });

  it('ABR-09 askApproval: emite la burbuja con voiceOk y respeta "solo clic"', async () => {
    const { bridge, of } = setup({ decision: { kind: 'chat' } });
    const pConfirm = bridge.askApproval({ toolName: 'mcp__ares__crear_carpeta', title: 'Crear carpeta', detail: 'C:\\x', voiceOk: true });
    const a1 = of('approval')[0];
    expect(a1).toMatchObject({ title: 'Crear carpeta', voiceOk: true });
    expect(bridge.resolveApproval(a1.id, true, { byVoice: true })).toBe(true);
    expect(await pConfirm).toBe(true);
    const pClick = bridge.askApproval({ toolName: 'mcp__ares__borrar', title: 'Mandar a la papelera', detail: 'C:\\x', voiceOk: false });
    const a2 = of('approval')[1];
    expect(bridge.resolveApproval(a2.id, true, { byVoice: true })).toBe(false); // exige clic
    expect(bridge.resolveApproval(a2.id, true)).toBe(true);
    expect(await pClick).toBe(true);
  });

  it('ABR-10 cancelar durante una aprobación la rechaza', async () => {
    const { bridge } = setup({ decision: { kind: 'chat' } });
    const p = bridge.askApproval({ toolName: 'mcp__ares__borrar', title: 'x', detail: 'y', voiceOk: false });
    await bridge.cancel();
    expect(await p).toBe(false);
  });

  /* ---------- Etapa 4: planes ---------- */
  const plan = {
    kind: 'plan', steps: [
      { action: 'crear_carpeta', params: { ruta: 'C:\\E\\Lote' } },
      { action: 'mover', params: { origen: 'C:\\D\\a.txt', destino: 'C:\\E\\Lote' } },
      { action: 'borrar', params: { ruta: 'C:\\D\\b.txt' } },
    ],
  };

  it('ABR-12 plan: muestra los pasos, una sola aprobación (voz ok) y pasos "confirm" pre-aprobados; "click" no', async () => {
    const { bridge, of, runner } = setup({ decision: plan });
    const p = bridge.send('creá… y mové… y borrá…');
    await vi.waitFor(() => expect(of('approval')).toHaveLength(1));
    const a = of('approval')[0];
    expect(a).toMatchObject({ title: 'Plan de 3 pasos', voiceOk: true });
    expect(a.detail).toMatch(/1\) Crear carpeta: C:\\E\\Lote/);
    expect(a.detail).toMatch(/3\) Mandar a la papelera: C:\\D\\b\.txt/);
    expect(of('text')[0]).toMatch(/^Voy a:/);
    bridge.resolveApproval(a.id, true, { byVoice: true });
    expect(await p).toMatchObject({ ok: true, route: 'plan' });
    const calls = runner.run.mock.calls;
    expect(calls.map((c) => c[0])).toEqual(['crear_carpeta', 'mover', 'borrar']);
    expect(calls[0][2]).toMatchObject({ preApproved: true });
    expect(calls[1][2]).toMatchObject({ preApproved: true });
    expect(calls[2][2]).toMatchObject({ preApproved: false });
    expect(new Set(calls.map((c) => c[2].actionId)).size).toBe(3);
    expect(of('text').at(-1)).toMatch(/✅ 1\).*\n✅ 2\).*\n✅ 3\)/s);
  });

  it('ABR-13 plan rechazado: no se ejecuta ningún paso', async () => {
    const { bridge, of, runner } = setup({ decision: plan });
    const p = bridge.send('x');
    await vi.waitFor(() => expect(of('approval')).toHaveLength(1));
    bridge.resolveApproval(of('approval')[0].id, false);
    await p;
    expect(runner.run).not.toHaveBeenCalled();
    expect(of('text').at(-1)).toMatch(/no hice ninguno/i);
  });

  it('ABR-14 un paso falla: se detiene y los siguientes quedan ⏭️', async () => {
    const run = vi.fn(async (name) => (name === 'mover' ? { ok: false, verified: false, text: 'No pude confirmar el movimiento.' } : { ok: true, verified: true, text: 'Hecho.' }));
    const { bridge, of } = setup({ decision: plan, run });
    const p = bridge.send('x');
    await vi.waitFor(() => expect(of('approval')).toHaveLength(1));
    bridge.resolveApproval(of('approval')[0].id, true);
    await p;
    expect(run.mock.calls.map((c) => c[0])).toEqual(['crear_carpeta', 'mover']);
    const summary = of('text').at(-1);
    expect(summary).toMatch(/✅ 1\)/);
    expect(summary).toMatch(/⚠️ 2\).*No pude confirmar/);
    expect(summary).toMatch(/⏭️ 3\)/);
    expect(of('state')).toContain('error');
  });

  /* ---------- Etapa 3: memoria compartida ---------- */
  it('ABR-15 lo hecho en local llega a Claude como datos, una sola vez; Claude queda en la charla local', async () => {
    const { createSharedContext } = await import('../src/core/shared-context.js');
    const shared = createSharedContext();
    let decision = { kind: 'action', action: 'crear_carpeta', params: { ruta: 'C:\\E\\Lote' } };
    const s = setup({ decision: () => decision, shared, runResult: { ok: true, verified: true, text: 'Creé la carpeta C:\\E\\Lote.' } });
    await s.bridge.send('creá una carpeta Lote');
    decision = { kind: 'chat' };
    await s.bridge.send('hola');
    decision = { kind: 'claude' };
    await s.bridge.send('¿qué hiciste recién?');
    const prompt1 = s.queryFn.calls[0].prompt;
    expect(prompt1).toMatch(/<local>[\s\S]*\[acción crear_carpeta\] ✅ Creé la carpeta[\s\S]*\[charla\] Señor: hola[\s\S]*<\/local>/);
    expect(prompt1.endsWith('¿qué hiciste recién?')).toBe(true);
    await s.bridge.send('¿y ahora?');
    expect(s.queryFn.calls[1].prompt).toBe('¿y ahora?');
    expect(s.localChat.remember).toHaveBeenCalledWith('¿qué hiciste recién?', 'Hecho por Claude');
  });

  it('ABR-16 cada paso de un plan queda en la memoria; ✚ (reset) la vacía', async () => {
    const { createSharedContext } = await import('../src/core/shared-context.js');
    const shared = createSharedContext();
    const s = setup({ decision: plan, shared });
    const p = s.bridge.send('x');
    await vi.waitFor(() => expect(s.of('approval')).toHaveLength(1));
    s.bridge.resolveApproval(s.of('approval')[0].id, true);
    await p;
    expect(shared.peek()).toHaveLength(3);
    expect(shared.lastObject()).toBeNull(); // el último paso fue borrar
    s.bridge.reset();
    expect(shared.peek()).toEqual([]);
  });

  it('ABR-11 sin router, el comportamiento anterior no cambia (routeFor)', async () => {
    const events = [];
    const localChat = { model: 'm', reply: vi.fn(async () => 'Hola.'), reset: vi.fn() };
    const bridge = createAgentBridge({ queryFn: claudeOk(), emit: (t, p) => events.push({ t, p }), getCwd: () => 'C:/p', localChat, getChatMode: () => 'auto' });
    expect(await bridge.send('hola')).toMatchObject({ route: 'local' });
  });
});
