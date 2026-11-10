// Escucha por voz (etapa 4): palabra de activación, órdenes habladas y filtro de
// alucinaciones de Whisper. Lógica pura (corre en el renderer).

export const LISTEN_MODES = Object.freeze(['off', 'push', 'wake']);
export const DEFAULT_LISTEN = Object.freeze({ mode: 'wake', wakeWords: Object.freeze(['oye ares', 'ares']) });

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Palabras normalizadas con la posición de cada una en el texto original.
function words(text) {
  const out = [];
  const re = /[\p{L}\p{N}]+/gu;
  let m;
  while ((m = re.exec(text))) out.push({ w: fold(m[0]), end: m.index + m[0].length });
  return out;
}

const COMMANDS = [
  ['pause', ['pausa', 'pausar', 'pausate', 'pausá']],
  ['resume', ['segui', 'sigue', 'seguir', 'continua', 'continuar']],
  ['stop', ['terminar', 'termina', 'terminá', 'basta']],
  ['confirm', ['confirmo']],
].map(([id, list]) => [id, new Set(list.map(fold))]);

const commandOf = (ws) => {
  if (ws.length !== 1) return null;
  for (const [id, set] of COMMANDS) if (set.has(ws[0].w)) return id;
  return null;
};

const EMPTY = Object.freeze({ wake: false, command: null, prompt: '' });

export function parseUtterance(text, { wakeWords = DEFAULT_LISTEN.wakeWords } = {}) {
  if (typeof text !== 'string' || !text.trim()) return { ...EMPTY };
  const ws = words(text);
  if (!ws.length) return { ...EMPTY };

  // La más larga primero: "oye ares" antes que "ares".
  const wakes = [...wakeWords].map((w) => words(w).map((x) => x.w)).filter((w) => w.length).sort((a, b) => b.length - a.length);
  const wake = wakes.find((w) => w.length <= ws.length && w.every((x, i) => ws[i].w === x));
  if (!wake) {
    const command = commandOf(ws);
    return { wake: false, command, prompt: '' };
  }
  const rest = ws.slice(wake.length);
  const prompt = text.slice(ws[wake.length - 1].end).replace(/^[\s,.;:!?…-]+/u, '').trim();
  const command = commandOf(rest);
  return { wake: true, command, prompt: command ? '' : prompt };
}

/* ---------- Vosk (detecta) + Whisper (transcribe) ---------- */

// Palabras de órdenes que conoce el modelo chico de Vosk en español.
const GRAMMAR_COMMANDS = ['pausa', 'seguí', 'sigue', 'continúa', 'terminar', 'termina', 'confirmo'];

export function kwsGrammar(wakeWords = DEFAULT_LISTEN.wakeWords) {
  return [...new Set([...wakeWords, ...GRAMMAR_COMMANDS, '[unk]'])];
}

/** Decide con el texto de Vosk (vocabulario cerrado) qué hacer con una frase. */
export function routeKeywords(voskText, opts = {}) {
  const r = parseUtterance(voskText, opts);
  if (r.command) return { type: 'command', command: r.command };
  if (r.wake) return { type: 'wake' };
  return { type: 'none' };
}

// Cómo suele escribir Whisper "Ares" / "Oye Ares" al comienzo (unido sin espacios).
const FUZZY_WAKE = /^(o|oy|oye|oi|oie|oe|os|ose|ole|ode|hoy|hey|ey|he)?h?ares$/;

/** Fin de la activación mal escrita por Whisper al comienzo, o -1. */
function fuzzyWakeEnd(text) {
  const ws = words(text);
  let joined = '';
  for (let k = 0; k < Math.min(3, ws.length); k++) {
    joined += ws[k].w;
    if (FUZZY_WAKE.test(joined)) return ws[k].end;
  }
  return -1;
}

/** ¿Whisper oyó la activación al comienzo (exacta o con las grafías típicas)? */
export function hasWake(text, opts = {}) {
  if (typeof text !== 'string' || !text.trim()) return false;
  return parseUtterance(text, opts).wake || fuzzyWakeEnd(text) >= 0;
}

/** Quita la palabra de activación del texto de Whisper. */
export function stripWake(text, opts = {}) {
  if (typeof text !== 'string') return '';
  const exact = parseUtterance(text, opts);
  if (exact.wake) return exact.prompt || (exact.command ? text.trim() : '');
  const end = fuzzyWakeEnd(text);
  return end >= 0 ? text.slice(end).replace(/^[\s,.;:!?…-]+/u, '').trim() : text.trim();
}

/** Orden que Whisper oyó sola (con o sin activación delante), o null. */
export function commandIn(text, opts = {}) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const r = parseUtterance(text, opts);
  if (r.command) return r.command;
  return parseUtterance(stripWake(text, opts), opts).command;
}

// Lo que Whisper suele "oír" en silencio o ruido.
const NOISE = [
  /^[\s.…,!¡?¿-]*$/u,
  /^[[(].*[\])]$/u,
  /gracias por ver/i,
  /suscr[ií]bete/i,
  /amara\.org/i,
  /subt[ií]tulos (realizados|por)/i,
];
export const isNoise = (text) => typeof text !== 'string' || NOISE.some((re) => re.test(text.trim()));

/* ---------- Preferencias de escucha ---------- */
const validMode = (m) => (typeof m === 'string' && LISTEN_MODES.includes(m) ? m : undefined);
function validWords(list) {
  if (!Array.isArray(list)) return undefined;
  const out = list
    .filter((w) => typeof w === 'string')
    .map((w) => fold(w).replace(/\s+/g, ' ').trim())
    .filter((w) => w && w.length <= 30 && /^[a-zñ ]+$/.test(w));
  return out.length ? [...new Set(out)] : undefined;
}

export function normalizeListen(input, current = DEFAULT_LISTEN) {
  const base = {
    mode: validMode(current?.mode) ?? DEFAULT_LISTEN.mode,
    wakeWords: validWords(current?.wakeWords) ?? [...DEFAULT_LISTEN.wakeWords],
  };
  if (!input || typeof input !== 'object') return base;
  return {
    mode: validMode(input.mode) ?? base.mode,
    wakeWords: validWords(input.wakeWords) ?? base.wakeWords,
  };
}
