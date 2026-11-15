// Acceso directo de inicio de Windows (`Startup\Ares.lnk`). Recibe `shell` de Electron.

import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';

export function createStartupShortcut({ file, shell, spec }) {
  const active = () => { try { return existsSync(file); } catch { return false; } };
  return {
    active,
    /** Deja el acceso directo como se pide y devuelve el estado real. */
    apply(enabled) {
      try {
        if (enabled) {
          if (!active()) { // si ya existe no se reescribe: conserva ícono y ajustes del Señor
            mkdirSync(dirname(file), { recursive: true });
            shell.writeShortcutLink(file, 'create', spec());
          }
        } else {
          rmSync(file, { force: true });
        }
      } catch { /* sin permiso: se informa el estado real */ }
      return active();
    },
  };
}
