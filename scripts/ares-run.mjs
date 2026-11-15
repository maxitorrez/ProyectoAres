#!/usr/bin/env node
// Envoltorio `ares-vigilar <comando>` (2026-11-15): corre el comando, muestra su salida tal cual y,
// si termina con código ≠ 0, deja en el buzón de Ares el comando, la carpeta y el final de
// la salida. Devuelve el mismo código que el comando.
// Buzón: $ARES_ERROR_INBOX o %APPDATA%\ares-desktop\error-inbox.jsonl.

import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { tailText, LIMITS } from '../src/core/error-watch.js';

const args = process.argv.slice(2);
if (args.length === 0) {
  process.stderr.write('Uso: ares-vigilar <comando> [argumentos]   (ejemplo: ares-vigilar npm test)\n');
  process.exit(2);
}

const inbox = process.env.ARES_ERROR_INBOX
  || join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'ares-desktop', 'error-inbox.jsonl');
const command = args.join(' ');
const KEEP = 64 * 1024; // solo el final de la salida
let tail = '';
const keep = (chunk) => {
  tail += chunk.toString('utf8');
  if (tail.length > KEEP * 2) tail = tail.slice(-KEEP);
};

// El Ctrl+C le llega al comando (misma consola); el envoltorio espera su código.
process.on('SIGINT', () => {});

const child = spawn(command, { shell: true, stdio: ['inherit', 'pipe', 'pipe'], windowsHide: false });
child.stdout.on('data', (c) => { process.stdout.write(c); keep(c); });
child.stderr.on('data', (c) => { process.stderr.write(c); keep(c); });

const finish = (code) => {
  if (code !== 0) {
    const record = {
      v: 1,
      source: 'wrapper',
      at: new Date().toISOString(),
      command,
      cwd: process.cwd(),
      exitCode: code,
      output: tailText(tail, { lines: LIMITS.outputLines, chars: LIMITS.output }),
    };
    try {
      mkdirSync(dirname(inbox), { recursive: true });
      appendFileSync(inbox, `${JSON.stringify(record)}\n`);
    } catch { /* sin buzón: el comando ya mostró su error */ }
  }
  process.exitCode = code;
};

child.on('error', (err) => { process.stderr.write(`ares: ${err.message}\n`); tail += err.message; finish(127); });
child.on('close', (code, signal) => finish(code ?? (signal ? 1 : 0)));
