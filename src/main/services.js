// Enciende a demanda los servicios compartidos de Ares (Headroom, OmniRoute) usando el
// mismo script que el comando `ares`, para que ambos caminos se comporten igual.
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = join(homedir(), '.local', 'bin', 'ares-services.ps1');

export function ensureService(name, timeoutMs = 90_000) {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, name],
      { windowsHide: true, timeout: timeoutMs },
      (err) => (err ? reject(new Error(`${name} no respondió`)) : resolve()));
  });
}

/** Entorno para Claude Code con Headroom; lanza si Headroom no está disponible. */
export async function headroomEnv() {
  await ensureService('headroom');
  return { ...process.env, ANTHROPIC_BASE_URL: 'http://127.0.0.1:8787' };
}
