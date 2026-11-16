import { describe, it, expect, vi } from 'vitest';
import { createAgentBridge, buildPersona, ARES_PERSONA } from '../src/main/agent-bridge.js';

/** Fake del SDK: devuelve un async generator; `script(options)` produce los mensajes. */
function fakeQuery(script) {
  const calls = [];
  const fn = vi.fn(({ prompt, options }) => {
    calls.push({ prompt, options });
    const gen = (async function* () { yield* await script(options, prompt); })();
    gen.interrupt = vi.fn(async () => {});
    fn.lastGen = gen;
    return gen;
  });
  fn.calls = calls;
  return fn;
}

const ok = (text, session = 's-1') => [
  { type: 'system', subtype: 'init', session_id: session },
  { type: 'assistant', message: { content: [{ type: 'text', text }] }, session_id: session },
  { type: 'result', subtype: 'success', is_error: false, result: text, session_id: session },
];

function setup(script, extra = {}) {
  const events = [];
  const queryFn = fakeQuery(script);
  const bridge = createAgentBridge({
    queryFn, emit: (type, payload) => events.push({ type, payload }), getCwd: () => 'C:/proyecto', ...extra,
  });
  const of = (t) => events.filter((e) => e.type === t).map((e) => e.payload);
  return { bridge, queryFn, events, of };
}

describe('agent-bridge', () => {
  it('AB-01 envía el prompt con cwd, systemPrompt preset y canUseTool (CA3)', async () => {
    const { bridge, queryFn } = setup(async () => ok('Hola, Señor'));
    await bridge.send('hola');
    const { prompt, options } = queryFn.calls[0];
    expect(prompt).toBe('hola');
    expect(options.cwd).toBe('C:/proyecto');
    expect(options.systemPrompt).toMatchObject({ type: 'preset', preset: 'claude_code' });
    expect(options.systemPrompt.append).toMatch(/Ares/);
    expect(typeof options.canUseTool).toBe('function');
  });

  it('AB-02 emite estados y la respuesta final (CA2, CA3)', async () => {
    const { bridge, of } = setup(async () => ok('Respuesta final'));
    await bridge.send('x');
    // Solo emite cuando el estado cambia (sin repetidos consecutivos)
    expect(of('state')).toEqual(['thinking', 'talking', 'success']);
    expect(of('text')).toContain('Respuesta final');
    expect(of('done')).toEqual([{ text: 'Respuesta final', isError: false }]);
  });

  it('AB-03 reanuda la sesión en el siguiente mensaje (CA7)', async () => {
    const { bridge, queryFn } = setup(async () => ok('ok', 'sesion-42'));
    await bridge.send('uno');
    await bridge.send('dos');
    expect(queryFn.calls[0].options.resume).toBeUndefined();
    expect(queryFn.calls[1].options.resume).toBe('sesion-42');
    expect(bridge.sessionId).toBe('sesion-42');
  });

  it('AB-04 reset olvida la sesión', async () => {
    const { bridge, queryFn } = setup(async () => ok('ok', 's-9'));
    await bridge.send('uno');
    bridge.reset();
    await bridge.send('dos');
    expect(queryFn.calls[1].options.resume).toBeUndefined();
  });

  it('AB-05 herramienta de lectura se permite sin aprobación (CA5)', async () => {
    let decision;
    const { bridge, of } = setup(async (options) => {
      decision = await options.canUseTool('Read', { file_path: 'a.js' }, { signal: new AbortController().signal });
      return ok('leído');
    });
    await bridge.send('x');
    expect(decision).toEqual({ behavior: 'allow', updatedInput: { file_path: 'a.js' } });
    expect(of('approval')).toHaveLength(0);
  });

  it('AB-06 escritura espera aprobación y se permite al aprobar (CA6)', async () => {
    let decision;
    const { bridge, of } = setup(async (options) => {
      decision = await options.canUseTool('Bash', { command: 'npm test' }, { signal: new AbortController().signal });
      return ok('hecho');
    });
    const p = bridge.send('x');
    await vi.waitFor(() => expect(of('approval')).toHaveLength(1));
    const req = of('approval')[0];
    expect(req.detail).toContain('npm test');
    expect(of('state')).toContain('waiting');
    bridge.resolveApproval(req.id, true);
    await p;
    expect(decision).toEqual({ behavior: 'allow', updatedInput: { command: 'npm test' } });
  });

  it('AB-07 rechazar devuelve deny con mensaje (CA6, R3)', async () => {
    let decision;
    const { bridge, of } = setup(async (options) => {
      decision = await options.canUseTool('Write', { file_path: 'b.md' }, { signal: new AbortController().signal });
      return ok('sin cambios');
    });
    const p = bridge.send('x');
    await vi.waitFor(() => expect(of('approval')).toHaveLength(1));
    bridge.resolveApproval(of('approval')[0].id, false);
    await p;
    expect(decision.behavior).toBe('deny');
    expect(decision.message).toMatch(/rechaz/i);
  });

  it('AB-08 no acepta un segundo pedido mientras hay uno en curso (R5)', async () => {
    let release;
    const gate = new Promise((r) => { release = r; });
    const { bridge } = setup(async () => { await gate; return ok('fin'); });
    const first = bridge.send('uno');
    expect(bridge.busy).toBe(true);
    await expect(bridge.send('dos')).resolves.toEqual({ ok: false, reason: 'busy' });
    release();
    await expect(first).resolves.toEqual({ ok: true });
    expect(bridge.busy).toBe(false);
  });

  it('AB-09 error del SDK → estado error y evento error, sin lanzar (CA9)', async () => {
    const { bridge, of } = setup(async () => { throw new Error('Claude Code no encontrado'); });
    await expect(bridge.send('x')).resolves.toEqual({ ok: false, reason: 'error' });
    expect(of('state').at(-1)).toBe('error');
    expect(of('error')[0]).toMatch(/Claude Code no encontrado/);
    expect(bridge.busy).toBe(false);
  });

  it('AB-10 result con error → done con isError (CA9)', async () => {
    const { bridge, of } = setup(async () => [
      { type: 'result', subtype: 'error_max_turns', is_error: true, errors: ['demasiados turnos'], session_id: 's' },
    ]);
    await bridge.send('x');
    expect(of('done')).toEqual([{ text: 'demasiados turnos', isError: true }]);
    expect(of('state').at(-1)).toBe('error');
  });

  it('AB-11 cancelar rechaza aprobaciones pendientes y aborta (R4)', async () => {
    let decision;
    const { bridge, of, queryFn } = setup(async (options) => {
      decision = await options.canUseTool('Edit', { file_path: 'a' }, { signal: new AbortController().signal });
      return ok('x');
    });
    const p = bridge.send('x');
    await vi.waitFor(() => expect(of('approval')).toHaveLength(1));
    await bridge.cancel();
    await p;
    expect(decision.behavior).toBe('deny');
    expect(queryFn.calls[0].options.abortController.signal.aborted).toBe(true);
    expect(queryFn.lastGen.interrupt).toHaveBeenCalled();
  });

  it('AB-13 informa la actividad de cada herramienta usada', async () => {
    const { bridge, of } = setup(async () => [
      { type: 'assistant', message: { content: [
        { type: 'tool_use', name: 'Read', input: { file_path: 'C:/p/app.js' } },
        { type: 'tool_use', name: 'Grep', input: { pattern: 'TODO' } },
      ] } },
      { type: 'result', subtype: 'success', is_error: false, result: 'ok' },
    ]);
    await bridge.send('x');
    expect(of('activity')).toEqual([
      { toolName: 'Read', summary: 'C:/p/app.js' },
      { toolName: 'Grep', summary: 'TODO' },
    ]);
  });

  it('AB-14 con trustedWorkspace, los scripts de Task Observer no piden aprobación', async () => {
    const ws = 'P:/Desarrollos';
    const cmd = `bash "C:/Users/maxit/.claude/plugins/cache/one-skill-to-rule-them-all/task-observer/3.9.0/scripts/session-start-scan.sh" "${ws}"`;
    let decision;
    const { bridge, of } = setup(async (options) => {
      decision = await options.canUseTool('Bash', { command: cmd }, { signal: new AbortController().signal });
      return ok('ok');
    }, { trustedWorkspace: ws });
    await bridge.send('x');
    expect(decision).toEqual({ behavior: 'allow', updatedInput: { command: cmd } });
    expect(of('approval')).toHaveLength(0);
  });

  it('AB-16 getEnv (puede ser async) define el entorno de Claude Code, p. ej. el proxy de Headroom', async () => {
    const { bridge, queryFn } = setup(async () => ok('x'), {
      getEnv: async () => ({ PATH: 'p', ANTHROPIC_BASE_URL: 'http://127.0.0.1:8787' }),
    });
    await bridge.send('x');
    expect(queryFn.calls[0].options.env).toEqual({ PATH: 'p', ANTHROPIC_BASE_URL: 'http://127.0.0.1:8787' });
  });

  it('AB-17 sin getEnv no se fuerza un entorno', async () => {
    const { bridge, queryFn } = setup(async () => ok('x'));
    await bridge.send('x');
    expect(queryFn.calls[0].options.env).toBeUndefined();
  });

  it('AB-18 si getEnv falla, se sigue sin él (sin compresión) y se avisa', async () => {
    const { bridge, queryFn, of } = setup(async () => ok('x'), { getEnv: async () => { throw new Error('headroom caído'); } });
    await expect(bridge.send('x')).resolves.toEqual({ ok: true });
    expect(queryFn.calls[0].options.env).toBeUndefined();
    expect(of('notice')[0]).toMatch(/headroom caído/);
  });

  it('AB-15 buildPersona agrega la ruta literal de Task Observer', () => {
    const dir = 'C:/Users/maxit/.claude/plugins/cache/one-skill-to-rule-them-all/task-observer/3.9.0';
    expect(buildPersona(dir)).toContain(dir);
    expect(buildPersona(dir)).toMatch(/Ares/);
    expect(buildPersona(null)).toBe(ARES_PERSONA);
  });

  it('AB-19 pasa los servidores MCP propios (capacidades de Ares) al SDK', async () => {
    const mcpServers = { ares: { type: 'sdk', name: 'ares' } };
    const { bridge, queryFn } = setup(async () => ok('x'), { mcpServers });
    await bridge.send('x');
    expect(queryFn.calls[0].options.mcpServers).toBe(mcpServers);
    const s2 = setup(async () => ok('x'));
    await s2.bridge.send('x');
    expect(s2.queryFn.calls[0].options.mcpServers).toBeUndefined();
  });

  it('AB-20 la aprobación indica si se puede confirmar por voz (voiceOk)', async () => {
    // 2026-11-15: abrir_app ya no pide aprobación (permisos escalonados); se usa crear_carpeta («Confirmo»).
    const voiceApprovable = vi.fn((tool) => tool === 'mcp__ares__crear_carpeta');
    const { bridge, of } = setup(async (options) => {
      await options.canUseTool('mcp__ares__crear_carpeta', { ruta: 'C:\\x' }, { signal: new AbortController().signal });
      await options.canUseTool('Bash', { command: 'rm x' }, { signal: new AbortController().signal });
      return ok('x');
    }, { voiceApprovable });
    const p = bridge.send('x');
    await vi.waitFor(() => expect(of('approval')).toHaveLength(1));
    expect(of('approval')[0].voiceOk).toBe(true);
    bridge.resolveApproval(of('approval')[0].id, true);
    await vi.waitFor(() => expect(of('approval')).toHaveLength(2));
    expect(of('approval')[1].voiceOk).toBe(false);
    bridge.resolveApproval(of('approval')[1].id, false);
    await p;
  });

  it('AB-21 resolveApproval por voz se niega si la herramienta exige clic', async () => {
    const { bridge, of } = setup(async (options) => {
      const d = await options.canUseTool('Bash', { command: 'del x' }, { signal: new AbortController().signal });
      return ok(d.behavior);
    }, { voiceApprovable: () => false });
    const p = bridge.send('x');
    await vi.waitFor(() => expect(of('approval')).toHaveLength(1));
    const { id } = of('approval')[0];
    expect(bridge.resolveApproval(id, true, { byVoice: true })).toBe(false);
    expect(bridge.resolveApproval(id, true)).toBe(true);
    await p;
  });

  it('AB-22 sin voiceApprovable, nada se confirma por voz (fail-safe)', async () => {
    const { bridge, of } = setup(async (options) => {
      await options.canUseTool('Edit', { file_path: 'a' }, { signal: new AbortController().signal });
      return ok('x');
    });
    const p = bridge.send('x');
    await vi.waitFor(() => expect(of('approval')).toHaveLength(1));
    expect(of('approval')[0].voiceOk).toBe(false);
    expect(bridge.resolveApproval(of('approval')[0].id, true, { byVoice: true })).toBe(false);
    bridge.resolveApproval(of('approval')[0].id, false);
    await p;
  });

  it('AB-12 resolveApproval con id desconocido no falla', () => {
    const { bridge } = setup(async () => ok('x'));
    expect(bridge.resolveApproval('no-existe', true)).toBe(false);
  });

  // Consumo del plan (2026-11-10)
  it('AB-23 rate_limit_event del SDK se emite como "limit" con tipo, uso y renovación', async () => {
    const { bridge, of } = setup(async () => [
      { type: 'rate_limit_event', session_id: 's', rate_limit_info: { status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.82, resetsAt: 1762822200 } },
      ...ok('x'),
    ]);
    await bridge.send('x');
    expect(of('limit')).toEqual([{ status: 'allowed_warning', type: 'five_hour', utilization: 0.82, resetsAt: 1762822200 }]);
  });

  it('AB-24 al terminar emite "spent" con los tokens del pedido', async () => {
    const { bridge, of } = setup(async () => [
      ...ok('x').slice(0, 2),
      { type: 'result', subtype: 'success', is_error: false, result: 'x', session_id: 's-1',
        usage: { input_tokens: 3, output_tokens: 120, cache_creation_input_tokens: 4000, cache_read_input_tokens: 20000 } },
    ]);
    await bridge.send('x');
    expect(of('spent')).toEqual([{ input: 3, output: 120, cacheWrite: 4000, cacheRead: 20000, total: 24123 }]);
  });

  it('AB-25 resultado sin usage no emite "spent"', async () => {
    const { bridge, of } = setup(async () => ok('x'));
    await bridge.send('x');
    expect(of('spent')).toEqual([]);
  });
});

/* ---------- Ruta local (Ollama) para la charla corta ---------- */
function fakeLocal(answers) {
  const local = {
    model: 'gemma4:e2b',
    calls: [],
    reply: vi.fn(async (prompt, { signal } = {}) => {
      local.calls.push({ prompt, signal });
      const a = answers.shift();
      if (typeof a === 'function') return a(signal);
      if (a instanceof Error) throw a;
      return a;
    }),
    reset: vi.fn(),
  };
  return local;
}

describe('agent-bridge · ruta local', () => {
  const withLocal = (answers, mode = 'auto', script = async () => ok('desde Claude')) => {
    const localChat = fakeLocal(answers);
    return { ...setup(script, { localChat, getChatMode: () => mode }), localChat };
  };

  it('AB-26 charla corta: responde Ollama, Claude no se llama y se informa 0 tokens del plan', async () => {
    const { bridge, queryFn, of, localChat } = withLocal(['Salve, Señor.']);
    const res = await bridge.send('Hola Ares');
    expect(res).toEqual({ ok: true, route: 'local' });
    expect(queryFn).not.toHaveBeenCalled();
    expect(localChat.calls[0].prompt).toBe('Hola Ares');
    expect(of('text')).toEqual(['Salve, Señor.']);
    expect(of('done')).toEqual([{ text: 'Salve, Señor.', isError: false }]);
    expect(of('spent')).toEqual([{ input: 0, output: 0, cacheWrite: 0, cacheRead: 0, total: 0, local: true, model: 'gemma4:e2b' }]);
    expect(of('state')).toEqual(['thinking', 'talking', 'success']);
    expect(bridge.busy).toBe(false);
  });

  it('AB-27 pedido de trabajo: va a Claude sin tocar Ollama', async () => {
    const { bridge, queryFn, localChat } = withLocal([]);
    await bridge.send('Corregí el error de main.js');
    expect(localChat.reply).not.toHaveBeenCalled();
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it('AB-28 acción rápida: siempre Claude aunque el modo sea local', async () => {
    const { bridge, queryFn, localChat } = withLocal([], 'local');
    await bridge.send('Hola', { action: 'review' });
    expect(localChat.reply).not.toHaveBeenCalled();
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it('AB-29 el modelo local deriva con [CLAUDE]: aviso y Claude recibe el pedido original', async () => {
    const { bridge, queryFn, of } = withLocal(['[CLAUDE]']);
    const res = await bridge.send('Necesito una mano');
    expect(res.route).toBe('claude');
    expect(of('notice').some((n) => /Claude/.test(n))).toBe(true);
    expect(queryFn.calls[0].prompt).toBe('Necesito una mano');
    expect(of('text')).toEqual(['desde Claude']);
  });

  it('AB-30 Ollama falla en automático: aviso y sigue con Claude', async () => {
    const { bridge, queryFn, of } = withLocal([new Error('Ollama no responde')]);
    await bridge.send('Hola');
    expect(of('notice').some((n) => /Ollama no responde/.test(n))).toBe(true);
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it('AB-31 Ollama falla en modo local forzado: error, sin gastar Claude', async () => {
    const { bridge, queryFn, of } = withLocal([new Error('Ollama no responde')], 'local');
    const res = await bridge.send('Hola');
    expect(res).toEqual({ ok: false, reason: 'error', route: 'local' });
    expect(queryFn).not.toHaveBeenCalled();
    expect(of('error')[0]).toMatch(/Ollama no responde/);
    expect(bridge.busy).toBe(false);
  });

  it('AB-32 en modo local forzado una derivación no gasta Claude: avisa cómo cambiar de modo', async () => {
    const { bridge, queryFn, of } = withLocal(['[CLAUDE]'], 'local');
    await bridge.send('Hola');
    expect(queryFn).not.toHaveBeenCalled();
    expect(of('done')[0].text).toMatch(/Automático|Claude/);
  });

  it('AB-33 cancelar durante la respuesta local corta la petición y no pasa a Claude', async () => {
    const { bridge, queryFn, localChat, of } = withLocal([(signal) => new Promise((_r, reject) => {
      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    })]);
    const p = bridge.send('Hola');
    await vi.waitFor(() => expect(localChat.calls.length).toBe(1));
    await bridge.cancel();
    const res = await p;
    expect(localChat.calls[0].signal.aborted).toBe(true);
    expect(res).toEqual({ ok: false, reason: 'cancelled', route: 'local' });
    expect(queryFn).not.toHaveBeenCalled();
    expect(of('error')).toEqual([]);
    expect(of('state').at(-1)).toBe('idle');
  });

  it('AB-34 reset también borra la charla local', () => {
    const { bridge, localChat } = withLocal([]);
    bridge.reset();
    expect(localChat.reset).toHaveBeenCalledTimes(1);
  });

  it('AB-35 sin localChat todo va a Claude como antes (mismo contrato de respuesta)', async () => {
    const { bridge, queryFn } = setup(async () => ok('x'));
    const res = await bridge.send('Hola');
    expect(res).toEqual({ ok: true });
    expect(queryFn).toHaveBeenCalledTimes(1);
  });
});
