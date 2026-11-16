import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { createCapabilityHandlers, createAresMcpServer } from '../src/main/capabilities-server.js';
import { formatAuditEntry } from '../src/core/audit-log.js';
import { DEFAULT_APPS, CAPABILITIES } from '../src/core/capabilities.js';

function fakeChild({ code = 0, out = '', err = '', hang = false } = {}) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.unref = vi.fn();
  child.kill = vi.fn(() => setTimeout(() => child.emit('close', null), 0));
  if (!hang) {
    setTimeout(() => {
      if (out) child.stdout.emit('data', Buffer.from(out));
      if (err) child.stderr.emit('data', Buffer.from(err));
      child.emit('close', code);
    }, 0);
  }
  return child;
}

function setup(over = {}) {
  const logs = [];
  const deps = {
    apps: DEFAULT_APPS,
    home: 'C:\\Users\\maxit',
    scriptsDir: 'D:\\scripts',
    listScripts: () => ['hola.ps1', 'lento.cmd'],
    openPath: vi.fn(async () => ''),
    openExternal: vi.fn(async () => {}),
    spawnFn: vi.fn(() => fakeChild({ out: 'listo\n' })),
    realpath: (p) => p,
    systemInfo: () => ({ equipo: 'PC', hora: '12:00' }),
    log: (e) => logs.push(e),
    now: () => '2026-11-06T12:00:00.000Z',
    scriptTimeoutMs: 50,
    ...over,
  };
  return { h: createCapabilityHandlers(deps), deps, logs };
}

const text = (r) => r.content.map((c) => c.text).join('\n');

describe('capabilities-server: consultas', () => {
  it('CS-01 listar_apps y listar_scripts devuelven nombres y registran la consulta', async () => {
    const { h, logs } = setup();
    expect(text(await h.listar_apps({}))).toMatch(/calculadora/);
    expect(text(await h.listar_scripts({}))).toMatch(/hola\.ps1/);
    expect(logs.map((l) => [l.tool, l.kind, l.outcome])).toEqual([['listar_apps', 'query', 'ok'], ['listar_scripts', 'query', 'ok']]);
  });

  it('CS-02 info_sistema devuelve los datos del equipo', async () => {
    const { h } = setup();
    expect(text(await h.info_sistema({}))).toMatch(/PC/);
  });
});

describe('capabilities-server: modificaciones', () => {
  it('CS-03 abrir_app lanza el exe del catálogo desacoplado y sin shell', async () => {
    const { h, deps, logs } = setup();
    const r = await h.abrir_app({ nombre: 'calculadora' });
    expect(r.isError).toBeFalsy();
    const [cmd, args, opts] = deps.spawnFn.mock.calls[0];
    expect(cmd).toBe('calc.exe');
    expect(args).toEqual([]);
    expect(opts).toMatchObject({ detached: true, shell: false, stdio: 'ignore' });
    expect(logs[0]).toMatchObject({ tool: 'abrir_app', kind: 'modify', outcome: 'ok' });
  });

  it('CS-04 abrir_app con uri usa openExternal; con nombre desconocido se rechaza sin lanzar', async () => {
    const { h, deps, logs } = setup();
    await h.abrir_app({ nombre: 'configuración' });
    expect(deps.openExternal).toHaveBeenCalledWith('ms-settings:');
    const r = await h.abrir_app({ nombre: 'cmd' });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/no está en la lista/);
    expect(deps.spawnFn).not.toHaveBeenCalled();
    expect(logs.at(-1).outcome).toBe('blocked');
  });

  it('CS-15 abrir_app de tipo appx abre el AppID con el shell de Windows, sin shell de comandos', async () => {
    const { h, deps } = setup();
    const r = await h.abrir_app({ nombre: 'WhatsApp' });
    expect(r.isError).toBeFalsy();
    const [cmd, args, opts] = deps.spawnFn.mock.calls[0];
    expect(cmd).toBe('explorer.exe');
    expect(args).toEqual(['shell:AppsFolder\\5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App']);
    expect(opts).toMatchObject({ detached: true, shell: false });
    expect(text(r)).toMatch(/WhatsApp/);
  });

  it('CS-16 ATAQUE: un AppID con caracteres raros no se lanza', async () => {
    for (const target of ['x" & calc', '..\\..\\cmd.exe', 'a|b', 'C:\\Windows\\cmd.exe', '']) {
      const { h, deps } = setup({ apps: { rara: { type: 'appx', target, label: 'Rara' } } });
      const r = await h.abrir_app({ nombre: 'rara' });
      expect(r.isError, target).toBe(true);
      expect(deps.spawnFn, target).not.toHaveBeenCalled();
    }
  });

  it('CS-05 abrir_ruta abre una carpeta permitida', async () => {
    const { h, deps } = setup();
    const r = await h.abrir_ruta({ ruta: 'D:\\fotos' });
    expect(r.isError).toBeFalsy();
    expect(deps.openPath).toHaveBeenCalledWith('D:\\fotos');
  });

  it('CS-06 abrir_ruta bloquea rutas sensibles y ejecutables, también tras resolver enlaces', async () => {
    const { h, deps, logs } = setup({ realpath: (p) => (p === 'D:\\atajo' ? 'C:\\Windows\\System32' : p) });
    for (const ruta of ['C:\\Windows', 'D:\\x.exe', 'D:\\atajo', 'relativa']) {
      const r = await h.abrir_ruta({ ruta });
      expect(r.isError, ruta).toBe(true);
    }
    expect(deps.openPath).not.toHaveBeenCalled();
    expect(logs.every((l) => l.outcome === 'blocked')).toBe(true);
  });

  it('CS-07 abrir_ruta informa si la ruta no existe o el sistema no puede abrirla', async () => {
    const { h } = setup({ realpath: () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); } });
    expect(text(await h.abrir_ruta({ ruta: 'D:\\nada' }))).toMatch(/no existe/);
    const s2 = setup({ openPath: async () => 'Sin aplicación asociada' });
    const r = await s2.h.abrir_ruta({ ruta: 'D:\\a.xyz' });
    expect(r.isError).toBe(true);
    expect(s2.logs.at(-1).outcome).toBe('error');
  });

  it('CS-08 ejecutar_script corre un script de la carpeta y devuelve código y salida', async () => {
    const { h, deps, logs } = setup();
    const r = await h.ejecutar_script({ nombre: 'hola.ps1', argumentos: ['x'] });
    expect(text(r)).toMatch(/código 0/);
    expect(text(r)).toMatch(/listo/);
    const [cmd, args, opts] = deps.spawnFn.mock.calls[0];
    expect(cmd).toBe('powershell.exe');
    expect(args).toContain('D:\\scripts\\hola.ps1');
    expect(opts).toMatchObject({ shell: false, cwd: 'D:\\scripts', windowsHide: true });
    expect(logs[0]).toMatchObject({ tool: 'ejecutar_script', outcome: 'ok' });
  });

  it('CS-09 ejecutar_script: fuera de la carpeta o con argumentos peligrosos no se lanza', async () => {
    const { h, deps } = setup();
    expect((await h.ejecutar_script({ nombre: 'otro.ps1' })).isError).toBe(true);
    expect((await h.ejecutar_script({ nombre: 'hola.ps1', argumentos: ['a & b'] })).isError).toBe(true);
    expect(deps.spawnFn).not.toHaveBeenCalled();
  });

  it('CS-10 ejecutar_script se corta al vencer el tiempo y lo informa', async () => {
    const child = fakeChild({ hang: true });
    const { h, logs } = setup({ spawnFn: vi.fn(() => child) });
    const r = await h.ejecutar_script({ nombre: 'lento.cmd' });
    expect(child.kill).toHaveBeenCalled();
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/tiempo/);
    expect(logs[0].outcome).toBe('error');
  });

  it('CS-11 código distinto de 0 es error y la salida se recorta', async () => {
    const { h } = setup({ spawnFn: vi.fn(() => fakeChild({ code: 3, err: 'x'.repeat(10_000) })) });
    const r = await h.ejecutar_script({ nombre: 'hola.ps1' });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/código 3/);
    expect(text(r).length).toBeLessThan(5000);
  });

  it('CS-12 una excepción del sistema se devuelve como error y se registra', async () => {
    const { h, logs } = setup({ spawnFn: vi.fn(() => { throw new Error('ENOENT calc'); }) });
    const r = await h.abrir_app({ nombre: 'calculadora' });
    expect(r.isError).toBe(true);
    expect(logs[0]).toMatchObject({ outcome: 'error' });
  });
});

describe('capabilities-server: servidor MCP', () => {
  it('CS-13 registra una herramienta por capacidad con el nombre y la marca de solo lectura', () => {
    const tools = [];
    const sdk = {
      tool: (name, description, shape, handler, extras) => { const t = { name, description, shape, handler, extras }; tools.push(t); return t; },
      createSdkMcpServer: (opts) => ({ type: 'sdk', name: opts.name, instance: opts }),
    };
    const { h } = setup();
    const server = createAresMcpServer({ handlers: h, sdk });
    expect(server.name).toBe('ares');
    expect(tools.map((t) => t.name).sort()).toEqual(CAPABILITIES.map((c) => c.name).sort());
    const listar = tools.find((t) => t.name === 'listar_apps');
    expect(listar.extras.annotations.readOnlyHint).toBe(true);
    const script = tools.find((t) => t.name === 'ejecutar_script');
    expect(script.extras.annotations.readOnlyHint).toBe(false);
    expect(script.extras.annotations.destructiveHint).toBe(true);
  });

  it('CS-14 cada herramienta tiene su esquema (con zod real) y las de solo clic se marcan destructivas', async () => {
    const { z } = await import('zod');
    const tools = [];
    const sdk = { tool: (name, d, shape, handler, extras) => { tools.push({ name, shape, extras }); return {}; }, createSdkMcpServer: (o) => o };
    const { h } = setup();
    createAresMcpServer({ handlers: h, sdk, z });
    for (const t of tools) expect(t.shape, t.name).toBeTypeOf('object');
    expect(Object.keys(tools.find((t) => t.name === 'copiar').shape).sort()).toEqual(['destino', 'origen']);
    expect(Object.keys(tools.find((t) => t.name === 'musica').shape)).toEqual(['consulta']);
    for (const n of ['borrar', 'cerrar_app', 'ejecutar_script']) expect(tools.find((t) => t.name === n).extras.annotations.destructiveHint, n).toBe(true);
    for (const n of ['copiar', 'abrir_web']) expect(tools.find((t) => t.name === n).extras.annotations.destructiveHint, n).toBe(false);
  });
});

describe('audit-log', () => {
  it('AL-01 arma una línea JSON con fecha, herramienta, tipo y resultado', () => {
    const line = formatAuditEntry({ ts: '2026-11-06T12:00:00Z', tool: 'abrir_app', kind: 'modify', input: { nombre: 'calc' }, outcome: 'ok' });
    expect(line.endsWith('\n')).toBe(true);
    expect(line.trim().split('\n')).toHaveLength(1);
    expect(JSON.parse(line)).toMatchObject({ ts: '2026-11-06T12:00:00Z', tool: 'abrir_app', kind: 'modify', input: { nombre: 'calc' }, outcome: 'ok' });
  });

  it('AL-04 conserva actionId y nivel de las acciones del catálogo (2026-11-15)', () => {
    const e = JSON.parse(formatAuditEntry({ tool: 'borrar', kind: 'modify', level: 'click', actionId: 'a-1', input: {}, outcome: 'ok' }));
    expect(e).toMatchObject({ level: 'click', actionId: 'a-1' });
    expect(JSON.parse(formatAuditEntry({ tool: 't', outcome: 'ok' }))).not.toHaveProperty('actionId');
  });

  it('AL-02 recorta textos largos y oculta campos que parecen secretos', () => {
    const e = JSON.parse(formatAuditEntry({ tool: 't', input: { texto: 'a'.repeat(2000), password: 'x', apiKey: 'y', token: 'z' }, detail: 'b\n'.repeat(500) }));
    expect(e.input.texto.length).toBeLessThanOrEqual(300);
    expect(e.input.password).toBe('[oculto]');
    expect(e.input.apiKey).toBe('[oculto]');
    expect(e.input.token).toBe('[oculto]');
    expect(e.detail.length).toBeLessThanOrEqual(300);
  });

  it('AL-03 tolera entradas raras sin lanzar', () => {
    const circ = {}; circ.self = circ;
    expect(() => JSON.parse(formatAuditEntry({ tool: 't', input: circ }))).not.toThrow();
    expect(() => JSON.parse(formatAuditEntry(null))).not.toThrow();
  });
});
