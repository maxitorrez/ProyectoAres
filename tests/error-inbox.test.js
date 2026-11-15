import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, appendFileSync, rmSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createErrorInbox } from '../src/main/error-inbox.js';

// Buzón real en disco: el gancho de PowerShell y el envoltorio agregan líneas JSON.
const dirs = [];
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'ares-inbox-')); dirs.push(d); return d; };
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const rec = (o = {}) => `${JSON.stringify({ v: 1, source: 'wrapper', command: 'npm test', cwd: 'x', exitCode: 1, ...o })}\n`;

describe('error-inbox (archivo real)', () => {
  it('EI-01 crea el archivo si no existe e ignora lo que ya había al arrancar', () => {
    const d = tmp();
    const file = join(d, 'sub', 'error-inbox.jsonl');
    const got = [];
    const inbox = createErrorInbox({ file, onEntry: (e) => got.push(e) });
    inbox.start();
    expect(existsSync(file)).toBe(true);
    inbox.check();
    expect(got).toEqual([]);

    const f2 = join(d, 'viejo.jsonl');
    writeFileSync(f2, rec({ command: 'viejo' }));
    const got2 = [];
    const i2 = createErrorInbox({ file: f2, onEntry: (e) => got2.push(e) });
    i2.start();
    i2.check();
    expect(got2).toEqual([]);
  });

  it('EI-02 entrega cada línea nueva una sola vez, en orden', () => {
    const file = join(tmp(), 'in.jsonl');
    const got = [];
    const inbox = createErrorInbox({ file, onEntry: (e) => got.push(e.command) });
    inbox.start();
    appendFileSync(file, rec({ command: 'a' }) + rec({ command: 'b' }));
    inbox.check();
    inbox.check();
    appendFileSync(file, rec({ command: 'c' }));
    inbox.check();
    expect(got).toEqual(['a', 'b', 'c']);
  });

  it('EI-03 una línea a medio escribir espera a completarse', () => {
    const file = join(tmp(), 'in.jsonl');
    const got = [];
    const inbox = createErrorInbox({ file, onEntry: (e) => got.push(e.command) });
    inbox.start();
    const full = rec({ command: 'partida' });
    appendFileSync(file, full.slice(0, 20));
    inbox.check();
    expect(got).toEqual([]);
    appendFileSync(file, full.slice(20));
    inbox.check();
    expect(got).toEqual(['partida']);
  });

  it('EI-04 líneas inválidas y comandos sin error se descartan sin cortar el resto', () => {
    const file = join(tmp(), 'in.jsonl');
    const got = [];
    const inbox = createErrorInbox({ file, onEntry: (e) => got.push(e.command) });
    inbox.start();
    appendFileSync(file, 'basura\n' + rec({ command: 'ok', exitCode: 0 }) + rec({ command: 'rg x', exitCode: 1 }) + rec({ command: 'malo' }));
    inbox.check();
    expect(got).toEqual(['malo']);
  });

  it('EI-05 si el archivo se vacía o lo reemplazan, sigue leyendo desde el comienzo', () => {
    const file = join(tmp(), 'in.jsonl');
    const got = [];
    const inbox = createErrorInbox({ file, onEntry: (e) => got.push(e.command) });
    inbox.start();
    appendFileSync(file, rec({ command: 'a' }));
    inbox.check();
    writeFileSync(file, rec({ command: 'n' }));
    inbox.check();
    expect(got).toEqual(['a', 'n']);
  });

  it('EI-06 al arrancar, un buzón de más de 1 MB se vacía', () => {
    const file = join(tmp(), 'in.jsonl');
    writeFileSync(file, 'x'.repeat(1_100_000));
    createErrorInbox({ file, onEntry: () => {} }).start();
    expect(statSync(file).size).toBe(0);
  });

  it('EI-07 si se borra el archivo, no lanza y lo vuelve a leer cuando reaparece', () => {
    const file = join(tmp(), 'in.jsonl');
    const got = [];
    const inbox = createErrorInbox({ file, onEntry: (e) => got.push(e.command) });
    inbox.start();
    rmSync(file);
    expect(() => inbox.check()).not.toThrow();
    writeFileSync(file, rec({ command: 'vuelve' }));
    inbox.check();
    expect(got).toEqual(['vuelve']);
  });

  it('EI-08 un onEntry que falla no frena las siguientes líneas', () => {
    const file = join(tmp(), 'in.jsonl');
    const got = [];
    const inbox = createErrorInbox({ file, onEntry: (e) => { if (e.command === 'a') throw new Error('x'); got.push(e.command); } });
    inbox.start();
    appendFileSync(file, rec({ command: 'a' }) + rec({ command: 'b' }));
    expect(() => inbox.check()).not.toThrow();
    expect(got).toEqual(['b']);
  });
});
