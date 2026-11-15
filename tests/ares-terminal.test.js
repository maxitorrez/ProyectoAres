import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseInboxLine } from '../src/core/error-watch.js';

// Gancho real de PowerShell 5.1 (scripts/ares-terminal.ps1), probado con powershell.exe de verdad.
const HOOK = resolve(__dirname, '..', 'scripts', 'ares-terminal.ps1');
const dirs = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function ps(body) {
  const d = mkdtempSync(join(tmpdir(), 'ares-ps-'));
  dirs.push(d);
  const inbox = join(d, 'error-inbox.jsonl');
  const script = `$ErrorActionPreference = 'Continue'; . '${HOOK.replace(/'/g, "''")}'; ${body}`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NoLogo', '-Command', script], {
    env: { ...process.env, ARES_ERROR_INBOX: inbox }, encoding: 'utf8', cwd: d,
  });
  const lines = existsSync(inbox) ? readFileSync(inbox, 'utf8').split('\n').filter(Boolean) : [];
  return { r, lines, out: r.stdout.trim(), cwd: d, inboxBytes: existsSync(inbox) ? readFileSync(inbox) : null };
}

describe.runIf(process.platform === 'win32')('ares-terminal.ps1 (gancho de PowerShell)', () => {
  it('PT-01 fallo de un programa: registro con su código', () => {
    const { lines, cwd } = ps(`Send-AresError (Get-AresFailure -Ok $false -Code 3 -CommandLine 'npm test' -NewError $null)`);
    expect(lines.length).toBe(1);
    expect(parseInboxLine(lines[0])).toMatchObject({ source: 'powershell', command: 'npm test', exitCode: 3, failed: true, cwd });
  });

  it('PT-02 fallo de un cmdlet: sin código, con el mensaje del error', () => {
    const { lines } = ps(`Get-Item 'C:\\no-existe-ares' 2>$null; $e = $Error[0]; Send-AresError (Get-AresFailure -Ok $false -Code 0 -CommandLine 'Get-Item C:\\no-existe-ares' -NewError $e)`);
    const e = parseInboxLine(lines[0]);
    expect(e).toMatchObject({ exitCode: null, failed: true });
    expect(e.message).toMatch(/no-existe-ares/);
  });

  it('PT-03 comando exitoso, el envoltorio `ares` y fallo sin código ni error: sin registro', () => {
    const { out, lines } = ps([
      `$a = Get-AresFailure -Ok $true -Code 0 -CommandLine 'dir' -NewError $null`,
      `$b = Get-AresFailure -Ok $false -Code 1 -CommandLine 'ares-vigilar npm test' -NewError $null`,
      `$c = Get-AresFailure -Ok $false -Code 0 -CommandLine 'algo' -NewError $null`,
      `"[$($null -eq $a)|$($null -eq $b)|$($null -eq $c)]"`,
    ].join('; '));
    expect(out).toBe('[True|True|True]');
    expect(lines).toEqual([]);
  });

  it('PT-04 UTF-8 sin BOM y acentos intactos', () => {
    const { lines, inboxBytes } = ps(`Send-AresError (Get-AresFailure -Ok $false -Code 1 -CommandLine 'echo café ñandú' -NewError $null)`);
    expect(inboxBytes[0]).not.toBe(0xef);
    expect(parseInboxLine(lines[0]).command).toBe('echo café ñandú');
  });

  it('PT-05 conserva el prompt que ya existía y no se envuelve dos veces', () => {
    const d = mkdtempSync(join(tmpdir(), 'ares-ps-'));
    dirs.push(d);
    const script = `function global:prompt { 'MIO> ' }; . '${HOOK}'; . '${HOOK}'; prompt`;
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NoLogo', '-Command', script], { encoding: 'utf8', cwd: d, env: { ...process.env, ARES_ERROR_INBOX: join(d, 'x.jsonl') } });
    expect(r.stdout.trim()).toBe('MIO>');
    expect(r.stderr).toBe('');
  });

  it('PT-06 el prompt sin historial (sesión no interactiva) no escribe ni falla', () => {
    const { r, lines } = ps(`$null = prompt; 'ok'`);
    expect(r.stdout.trim().endsWith('ok')).toBe(true);
    expect(r.stderr).toBe('');
    expect(lines).toEqual([]);
  });

  it('PT-07 la función `ares-vigilar` existe y apunta al envoltorio', () => {
    const { out } = ps(`(Get-Command ares-vigilar).CommandType.ToString() + '|' + ((Get-Command ares-vigilar).Definition -match 'ares-run\\.mjs')`);
    expect(out).toBe('Function|True');
  });

  it('PT-09 no tapa el comando `ares` del Señor (lanzador de Claude Code, 2026-11-05)', () => {
    const { out } = ps(`[string](Get-Command ares -All -ErrorAction SilentlyContinue | Where-Object CommandType -eq 'Function' | Measure-Object).Count`);
    expect(out).toBe('0');
  });

  it('PT-08 buzón inaccesible: no rompe la terminal', () => {
    const { r } = ps(`$global:AresInbox = 'Z:\\\\no\\\\existe\\\\x.jsonl'; Send-AresError (Get-AresFailure -Ok $false -Code 1 -CommandLine 'x' -NewError $null); 'sigue'`);
    expect(r.stdout.trim()).toBe('sigue');
    expect(r.stderr).toBe('');
  });
});
