import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseInboxLine } from '../src/core/error-watch.js';

// Envoltorio real `ares <comando>`: proceso de verdad, buzón en disco.
const SCRIPT = resolve(__dirname, '..', 'scripts', 'ares-run.mjs');
const dirs = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function run(args) {
  const d = mkdtempSync(join(tmpdir(), 'ares-run-'));
  dirs.push(d);
  const inbox = join(d, 'error-inbox.jsonl');
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { env: { ...process.env, ARES_ERROR_INBOX: inbox }, encoding: 'utf8', cwd: d });
  const lines = existsSync(inbox) ? readFileSync(inbox, 'utf8').split('\n').filter(Boolean) : [];
  return { r, lines, cwd: d };
}

describe('ares-run (envoltorio)', () => {
  it('AR-01 comando que falla: muestra su salida, devuelve su código y deja un registro con la salida', () => {
    const { r, lines, cwd } = run(['node', '-e', '"console.log(\'hola\'); console.error(\'FALLO grave\'); process.exit(3)"']);
    expect(r.status).toBe(3);
    expect(r.stdout).toContain('hola');
    expect(r.stderr).toContain('FALLO grave');
    expect(lines.length).toBe(1);
    const e = parseInboxLine(lines[0]);
    expect(e).toMatchObject({ source: 'wrapper', exitCode: 3, failed: true, cwd });
    expect(e.command).toContain('node -e');
    expect(e.output).toContain('hola');
    expect(e.output).toContain('FALLO grave');
  });

  it('AR-02 comando que termina bien: no deja registro', () => {
    const { r, lines } = run(['node', '-e', '"console.log(1)"']);
    expect(r.status).toBe(0);
    expect(lines).toEqual([]);
  });

  it('AR-03 sin comando: explica el uso y sale con 2, sin registro', () => {
    const { r, lines } = run([]);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/uso/i);
    expect(lines).toEqual([]);
  });

  it('AR-04 salida enorme: el registro guarda solo el final', () => {
    const { lines } = run(['node', '-e', '"for (let i = 0; i < 5000; i++) console.log(\'linea \' + i); process.exit(1)"']);
    const e = parseInboxLine(lines[0]);
    expect(e.output).toContain('linea 4999');
    expect(e.output).not.toContain('linea 10\n');
  });

  it('AR-05 comando inexistente: código ≠ 0 y registro', () => {
    const { r, lines } = run(['comando-que-no-existe-ares']);
    expect(r.status).not.toBe(0);
    expect(lines.length).toBe(1);
  });
});
