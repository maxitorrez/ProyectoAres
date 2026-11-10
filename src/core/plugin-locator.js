// Ubica la carpeta instalada de Task Observer (versión más nueva con scripts/skill-load.sh).
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const cmpVersion = (a, b) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
};

export function findTaskObserverDir(home) {
  const base = join(home, '.claude', 'plugins', 'cache', 'one-skill-to-rule-them-all', 'task-observer');
  let versions;
  try { versions = readdirSync(base); } catch { return null; }
  const valid = versions
    .filter((v) => /^\d+(\.\d+)*$/.test(v) && existsSync(join(base, v, 'scripts', 'skill-load.sh')))
    .sort(cmpVersion);
  return valid.length ? join(base, valid.at(-1)).replace(/\\/g, '/') : null;
}
