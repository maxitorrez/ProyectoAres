// Decide quién responde cada mensaje: el modelo local (Ollama, 0 tokens del plan) o Claude.
// Regla: la charla corta va a local; todo lo que huela a trabajo va a Claude. Ante la duda, Claude.

export const CHAT_MODES = Object.freeze([
  { id: 'auto', label: 'Automático', title: 'Charla corta en local (gratis); trabajo con Claude' },
  { id: 'local', label: 'Local', title: 'Todo con el modelo local: 0 tokens del plan, sin herramientas' },
  { id: 'claude', label: 'Claude', title: 'Todo con Claude, como antes' },
]);
export const DEFAULT_CHAT_MODE = 'auto';
export const ESCALATE_TOKEN = '[CLAUDE]';

const IDS = new Set(CHAT_MODES.map((m) => m.id));

export function normalizeChatMode(value, fallback = DEFAULT_CHAT_MODE) {
  if (IDS.has(value)) return value;
  return IDS.has(fallback) ? fallback : DEFAULT_CHAT_MODE;
}

const MAX_LOCAL_CHARS = 160;

// Raíces de verbos y sustantivos de trabajo (sin tildes, en minúsculas).
const WORK_WORDS = [
  'abr', 'archiv', 'carpet', 'codig', 'corregi', 'correg', 'arregl', 'ejecut', 'corr[eé] ', 'instal',
  'desinstal', 'cre[aá]', 'escrib', 'edit', 'modific', 'borr', 'elimin', 'renombr', 'mov[eé]', 'copi',
  'busc', 'encontr', 'revis', 'analiz', 'document', 'test', 'prueba', 'depur', 'debug', 'error', 'bug',
  'commit', 'git', 'npm', 'node', 'python', 'script', 'comando', 'terminal', 'consola', 'configur',
  'proyecto', 'vault', 'nota', 'skill', 'servidor', 'api', 'base de datos', 'deploy', 'compil',
  'refactor', 'implement', 'program', 'funcion', 'clase', 'automatiz', 'descarg', 'navega', 'pagina',
  'web', 'mail', 'correo', 'calendario', 'pantalla', 'sistema', 'memoria', 'disco', 'aplicacion', 'app',
  'resum', 'traduc', 'investig', 'compar', 'calcul', 'plan', 'tarea', 'pendiente', 'consumo', 'token',
  // Lo que el modelo local no sabe (medido 2026-11-10: responde "no tengo acceso").
  'hora', 'fecha', 'dia es', 'clima', 'tiempo hace', 'llover', 'llueve', 'temperatura', 'noticia',
];
const WORK_RE = new RegExp(`(^|[^a-zñ])(${WORK_WORDS.join('|')})`, 'i');
const TECH_RE = /```|https?:\/\/|[a-z]:\\|\/[\w.-]+\/|\.(js|ts|py|md|json|html|css|txt|ps1|sh|bat|exe)\b/i;

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** 'local' | 'claude' para un mensaje, según el modo elegido. */
export function routeFor(text, mode, { action } = {}) {
  if (action) return 'claude'; // las acciones rápidas son trabajo por definición
  const m = normalizeChatMode(mode);
  if (m === 'claude') return 'claude';
  if (m === 'local') return 'local';
  if (typeof text !== 'string' || !text.trim()) return 'claude';
  const t = text.trim();
  if (t.length > MAX_LOCAL_CHARS) return 'claude';
  if (TECH_RE.test(t)) return 'claude';
  if (WORK_RE.test(fold(t))) return 'claude';
  return 'local';
}

// Los modelos chicos rara vez usan la marca: dicen que no pueden. Eso también se deriva.
const CANNOT_RE = /\bno (tengo|dispongo de|cuento con) (acceso|forma|manera|informaci[oó]n)|\bno puedo (acceder|ver|consultar|saber)/i;

/** El modelo local pide derivar a Claude (con la marca o diciendo que no puede). */
export function isEscalation(text) {
  if (typeof text !== 'string') return false;
  return text.toUpperCase().includes(ESCALATE_TOKEN) || CANNOT_RE.test(text);
}
