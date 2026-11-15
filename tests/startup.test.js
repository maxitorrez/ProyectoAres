import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizeAutostart, DEFAULT_AUTOSTART, startupShortcutSpec } from '../src/core/startup.js';
import { createStartupShortcut } from '../src/main/startup-shortcut.js';

// Decisión del Señor 2026-11-15: interruptor en 🎭, encendido por defecto.
// Ares ya arrancaba con Windows por `Startup\Ares.lnk` (2026-11-05): el interruptor maneja ese
// mismo acceso directo; una entrada en el registro lo duplicaría y "Apagado" no lo detendría.
describe('startup: preferencia', () => {
  it('ST-01 encendido por defecto', () => {
    expect(DEFAULT_AUTOSTART).toBe(true);
    expect(normalizeAutostart(undefined)).toBe(true);
  });

  it('ST-02 solo un booleano cambia el valor; lo demás conserva el anterior', () => {
    expect(normalizeAutostart(false)).toBe(false);
    expect(normalizeAutostart(true, false)).toBe(true);
    for (const v of ['false', 0, null, {}, 'si']) expect(normalizeAutostart(v, false), String(v)).toBe(false);
  });

  it('ST-03 en desarrollo el acceso directo abre electron.exe con la carpeta de la app (entre comillas)', () => {
    expect(startupShortcutSpec({ packaged: false, execPath: 'P:\\A\\electron.exe', appPath: 'P:\\Desarrollos\\ProyectoAres' }))
      .toEqual({ target: 'P:\\A\\electron.exe', args: '"P:\\Desarrollos\\ProyectoAres"', cwd: 'P:\\Desarrollos\\ProyectoAres', description: 'Ares' });
  });

  it('ST-04 empaquetada abre su propio .exe sin argumentos', () => {
    expect(startupShortcutSpec({ packaged: true, execPath: 'C:\\Ares\\Ares.exe', appPath: 'C:\\Ares\\resources\\app.asar' }))
      .toEqual({ target: 'C:\\Ares\\Ares.exe', args: '', cwd: 'C:\\Ares', description: 'Ares' });
  });
});

describe('startup: acceso directo (carpeta real, shell simulado)', () => {
  const dirs = [];
  afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
  const setup = () => {
    const d = mkdtempSync(join(tmpdir(), 'ares-startup-'));
    dirs.push(d);
    const file = join(d, 'Startup', 'Ares.lnk');
    const shell = { writeShortcutLink: vi.fn((p) => { writeFileSync(p, 'lnk'); return true; }) };
    const spec = { target: 'e.exe', args: '"x"', cwd: 'x', description: 'Ares' };
    return { file, shell, sc: createStartupShortcut({ file, shell, spec: () => spec }), spec };
  };

  it('ST-05 encender crea el acceso directo (y la carpeta) si falta', () => {
    const { file, shell, sc, spec } = setup();
    expect(sc.active()).toBe(false);
    expect(sc.apply(true)).toBe(true);
    expect(shell.writeShortcutLink).toHaveBeenCalledWith(file, 'create', spec);
    expect(existsSync(file)).toBe(true);
  });

  it('ST-06 si ya existe, encender no lo reescribe (conserva el ícono y lo que el Señor ajustó)', () => {
    const { shell, sc } = setup();
    sc.apply(true);
    sc.apply(true);
    expect(shell.writeShortcutLink).toHaveBeenCalledTimes(1);
  });

  it('ST-07 apagar lo borra; apagar dos veces no falla', () => {
    const { file, sc } = setup();
    sc.apply(true);
    expect(sc.apply(false)).toBe(false);
    expect(existsSync(file)).toBe(false);
    expect(() => sc.apply(false)).not.toThrow();
  });

  it('ST-08 si Windows no deja crearlo, informa el estado real sin lanzar', () => {
    const { sc } = setup();
    const broken = createStartupShortcut({ file: join(tmpdir(), 'no', 'existe', '\0', 'x.lnk'), shell: { writeShortcutLink: () => { throw new Error('denegado'); } }, spec: () => ({}) });
    expect(broken.apply(true)).toBe(false);
    expect(sc.active()).toBe(false);
  });
});
