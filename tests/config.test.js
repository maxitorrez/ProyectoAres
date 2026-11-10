import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, saveConfig } from '../src/core/config.js';

let dir;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ares-cfg-')); });

describe('config (CA8)', () => {
  it('CF-01 sin archivo devuelve los valores por defecto', () => {
    expect(loadConfig(join(dir, 'c.json'), { cwd: 'C:/vault' })).toEqual({ cwd: 'C:/vault' });
  });

  it('CF-02 guarda y vuelve a leer', () => {
    const f = join(dir, 'c.json');
    saveConfig(f, { cwd: 'C:/otro' });
    expect(loadConfig(f, { cwd: 'C:/vault' })).toEqual({ cwd: 'C:/otro' });
    expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual({ cwd: 'C:/otro' });
  });

  it('CF-03 archivo corrupto no rompe: usa los valores por defecto', () => {
    const f = join(dir, 'c.json');
    writeFileSync(f, '{ esto no es json');
    expect(loadConfig(f, { cwd: 'C:/vault' })).toEqual({ cwd: 'C:/vault' });
  });

  it('CF-04 completa claves faltantes con los valores por defecto', () => {
    const f = join(dir, 'c.json');
    writeFileSync(f, JSON.stringify({ cwd: 'C:/x' }));
    expect(loadConfig(f, { cwd: 'C:/vault', x: 1 })).toEqual({ cwd: 'C:/x', x: 1 });
  });

  it('CF-05 crea la carpeta si no existe', () => {
    const f = join(dir, 'sub', 'c.json');
    saveConfig(f, { cwd: 'C:/y' });
    expect(loadConfig(f, {})).toEqual({ cwd: 'C:/y' });
  });
});
