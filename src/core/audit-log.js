// Registro de capacidades (JSONL): una línea por uso, con textos recortados y
// campos que parecen secretos ocultos.

const MAX = 300;
const SECRET_KEY = /pass|token|secret|key|credential|contrase/i;

function clean(value, depth = 0, seen = new WeakSet()) {
  if (typeof value === 'string') return value.length > MAX ? `${value.slice(0, MAX - 1)}…` : value;
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value !== 'object' || depth > 4) return String(value).slice(0, MAX);
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => clean(v, depth + 1, seen));
  const out = {};
  for (const [k, v] of Object.entries(value).slice(0, 30)) out[k] = SECRET_KEY.test(k) ? '[oculto]' : clean(v, depth + 1, seen);
  return out;
}

export function formatAuditEntry(entry) {
  const e = entry && typeof entry === 'object' ? entry : {};
  return `${JSON.stringify({
    ts: typeof e.ts === 'string' ? e.ts : new Date().toISOString(),
    tool: clean(e.tool ?? ''),
    kind: clean(e.kind ?? ''),
    ...(e.level != null ? { level: clean(String(e.level)) } : {}),
    ...(e.actionId != null ? { actionId: clean(String(e.actionId)) } : {}),
    input: clean(e.input ?? {}),
    outcome: clean(e.outcome ?? ''),
    ...(e.detail != null ? { detail: clean(String(e.detail)) } : {}),
  })}\n`;
}
