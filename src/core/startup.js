// Inicio automático con Windows (decisión del Señor 2026-11-15: interruptor en 🎭, encendido).
// Ares arranca por `Startup\Ares.lnk` (desde 2026-11-05); el interruptor maneja ese acceso directo.

import { win32 } from 'node:path';

export const DEFAULT_AUTOSTART = true;

/** Solo un booleano cambia el valor; cualquier otra cosa conserva el anterior. */
export function normalizeAutostart(value, fallback = DEFAULT_AUTOSTART) {
  return typeof value === 'boolean' ? value : fallback;
}

/** Datos para `shell.writeShortcutLink`. En desarrollo, electron.exe + la carpeta de la app. */
export function startupShortcutSpec({ packaged, execPath, appPath }) {
  return packaged
    ? { target: execPath, args: '', cwd: win32.dirname(execPath), description: 'Ares' }
    : { target: execPath, args: `"${appPath}"`, cwd: appPath, description: 'Ares' };
}
