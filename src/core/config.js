// Configuración persistente de Ares (carpeta de proyecto activa, etc.).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function loadConfig(file, defaults) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    return { ...defaults, ...(data && typeof data === 'object' ? data : {}) };
  } catch {
    return { ...defaults };
  }
}

export function saveConfig(file, config) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(config, null, 2), 'utf8');
}
