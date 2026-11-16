import { describe, it, expect, vi } from 'vitest';
import { createActionRunner } from '../src/main/action-runner.js';

// Ejecutor común: validar → confinar (realpath) → aprobación según nivel → ejecutar → verificar → registrar.
const ROOT = 'C:\\Users\\u\\Downloads';
const ctx = { home: 'C:\\Users\\u', roots: [ROOT, 'P:\\'], places: { descargas: ROOT }, apps: {} };

function setup(over = {}) {
  const log = vi.fn();
  const requestApproval = vi.fn(async () => true);
  const executors = {
    crear_carpeta: vi.fn(async ({ ruta }) => ({ ok: true, verified: true, text: `Creé ${ruta}.` })),
    borrar: vi.fn(async () => ({ ok: true, verified: true, text: 'A la papelera.' })),
    buscar_web: vi.fn(async () => ({ ok: true, verified: true, text: 'Busqué.' })),
    copiar: vi.fn(async () => ({ ok: false, verified: false, text: 'No pude confirmar la copia.' })),
    mover: vi.fn(async () => { throw new Error('disco lleno'); }),
  };
  const legacy = { abrir_app: vi.fn(async () => ({ content: [{ type: 'text', text: 'Abrí Calculadora.' }] })) };
  const runner = createActionRunner({
    getCtx: () => ({ ...ctx, apps: { calculadora: { type: 'exe', target: 'calc.exe' } } }),
    executors, legacy, log, requestApproval,
    realpath: (p) => p, // sin enlaces por defecto
    ...over,
  });
  return { runner, log, requestApproval, executors, legacy };
}

describe('action-runner', () => {
  it('AR-R01 acción libre: sin aprobación, ejecuta, registra ok', async () => {
    const { runner, requestApproval, log } = setup();
    const r = await runner.run('buscar_web', { consulta: 'clima' });
    expect(r).toMatchObject({ ok: true, verified: true, text: 'Busqué.' });
    expect(requestApproval).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ tool: 'buscar_web', outcome: 'ok', input: { consulta: 'clima' } }));
  });

  it('AR-R02 "confirm" pide aprobación con voz permitida; "click" sin voz', async () => {
    const { runner, requestApproval } = setup();
    await runner.run('crear_carpeta', { ruta: `${ROOT}\\Nueva` });
    expect(requestApproval).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Crear carpeta', detail: `${ROOT}\\Nueva`, voiceOk: true, toolName: 'mcp__ares__crear_carpeta' }));
    await runner.run('borrar', { ruta: `${ROOT}\\x.zip` });
    expect(requestApproval).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Mandar a la papelera', voiceOk: false }));
  });

  it('AR-R03 rechazada: no ejecuta y lo registra', async () => {
    const { runner, executors, log } = setup({ requestApproval: vi.fn(async () => false) });
    const r = await runner.run('borrar', { ruta: `${ROOT}\\x.zip` });
    expect(r).toMatchObject({ ok: false, rejected: true });
    expect(executors.borrar).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ tool: 'borrar', outcome: 'rejected' }));
  });

  it('AR-R04 preApproved (Claude ya la aprobó en canUseTool): no vuelve a preguntar', async () => {
    const { runner, requestApproval, executors } = setup();
    await runner.run('borrar', { ruta: `${ROOT}\\x.zip` }, { preApproved: true });
    expect(requestApproval).not.toHaveBeenCalled();
    expect(executors.borrar).toHaveBeenCalled();
  });

  it('AR-R05 inválida: no pide aprobación ni ejecuta; devuelve el dato que falta', async () => {
    const { runner, requestApproval, executors } = setup();
    expect(await runner.run('crear_carpeta', {})).toMatchObject({ ok: false, missing: 'ruta' });
    expect(await runner.run('borrar', { ruta: 'C:\\Windows\\x' })).toMatchObject({ ok: false });
    expect(requestApproval).not.toHaveBeenCalled();
    expect(executors.crear_carpeta).not.toHaveBeenCalled();
  });

  it('AR-R06 ATAQUE: un enlace dentro de Descargas que apunta a Windows se rechaza tras realpath', async () => {
    const realpath = vi.fn((p) => (p.startsWith(`${ROOT}\\enlace`) ? p.replace(`${ROOT}\\enlace`, 'C:\\Windows\\System32') : p));
    const { runner, executors, requestApproval } = setup({ realpath });
    const r = await runner.run('borrar', { ruta: `${ROOT}\\enlace\\drivers` });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/fuera|sensible/i);
    expect(executors.borrar).not.toHaveBeenCalled();
    expect(requestApproval).not.toHaveBeenCalled();
  });

  it('AR-R07 ATAQUE: destino nuevo bajo un enlace que sale de las carpetas: se revisa el padre real', async () => {
    const realpath = vi.fn((p) => {
      if (p === `${ROOT}\\enlace`) return 'C:\\Users\\u\\AppData\\Roaming';
      if (p.startsWith(`${ROOT}\\enlace\\`)) { const e = new Error('no existe'); e.code = 'ENOENT'; throw e; }
      return p;
    });
    const { runner, executors } = setup({ realpath });
    expect((await runner.run('crear_carpeta', { ruta: `${ROOT}\\enlace\\nueva\\otra` })).ok).toBe(false);
    expect(executors.crear_carpeta).not.toHaveBeenCalled();
  });

  it('AR-R08 el mismo actionId no se ejecuta dos veces (§5.4)', async () => {
    const { runner, executors } = setup();
    await runner.run('buscar_web', { consulta: 'x' }, { actionId: 'a-1' });
    const again = await runner.run('buscar_web', { consulta: 'x' }, { actionId: 'a-1' });
    expect(again).toMatchObject({ ok: false, duplicate: true });
    expect(executors.buscar_web).toHaveBeenCalledTimes(1);
  });

  it('AR-R09 sin verificación no es "hecho"; una excepción es error registrado', async () => {
    const { runner, log } = setup();
    expect(await runner.run('copiar', { origen: `${ROOT}\\a`, destino: 'P:\\b' })).toMatchObject({ ok: false, verified: false });
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ tool: 'copiar', outcome: 'unverified' }));
    const r = await runner.run('mover', { origen: `${ROOT}\\a`, destino: 'P:\\b' });
    expect(r).toMatchObject({ ok: false, text: expect.stringMatching(/disco lleno/) });
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ tool: 'mover', outcome: 'error' }));
  });

  it('AR-R10 acciones existentes van a su handler (que ya registra): sin doble registro', async () => {
    const { runner, legacy, log } = setup();
    const r = await runner.run('abrir_app', { nombre: 'calculadora' });
    expect(r).toMatchObject({ ok: true, text: 'Abrí Calculadora.' });
    expect(legacy.abrir_app).toHaveBeenCalledWith({ nombre: 'calculadora' });
    expect(log).not.toHaveBeenCalled();
  });

  it('AR-R11 acción sin ejecutor: error claro, sin lanzar', async () => {
    const { runner } = setup({ executors: {} });
    expect(await runner.run('musica', { consulta: 'x' })).toMatchObject({ ok: false });
  });

  it('AR-R12 un registro que falla no cambia el resultado', async () => {
    const { runner } = setup({ log: () => { throw new Error('disco'); } });
    expect(await runner.run('buscar_web', { consulta: 'x' })).toMatchObject({ ok: true });
  });
});
