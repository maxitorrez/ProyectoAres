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
  while ((m = re.exec(text))) out.push({ w: fold(m[0]), start: m.index, end: m.index + m[0].length });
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

// Nombrado fuera del comienzo (2026-11-16): solo en frases cortas, para no reaccionar a la TV
// ni a charlas ajenas. Un saludo delante («che Ares», «hola Ares») cuenta como el comienzo.
export const MENTION_MAX_WORDS = 8;
const GREETINGS = new Set(['che', 'hola', 'hey', 'ey', 'eh', 'oye', 'oi', 'bueno', 'dale', 'mira', 'mirá', 'escucha', 'escuchá'].map(fold));
const LEAD = /^[\s,.;:!?…-]+/u;

function findWake(ws, wakes) {
  for (let i = 0; i < ws.length; i++) {
    const wake = wakes.find((w) => i + w.length <= ws.length && w.every((x, k) => ws[i + k].w === x));
    if (wake) return { at: i, len: wake.length };
  }
  return null;
}

export function parseUtterance(text, opts) {
  const { where, ...r } = locate(text, opts); // eslint-disable-line no-unused-vars
  return r;
}

// Como parseUtterance, más dónde se oyó el nombre: 'start' | 'end' | 'middle' | null.
function locate(text, { wakeWords = DEFAULT_LISTEN.wakeWords } = {}) {
  if (typeof text !== 'string' || !text.trim()) return { ...EMPTY };
  const ws = words(text);
  if (!ws.length) return { ...EMPTY };

  // La más larga primero: "oye ares" antes que "ares".
  const wakes = [...wakeWords].map((w) => words(w).map((x) => x.w)).filter((w) => w.length).sort((a, b) => b.length - a.length);
  const found = findWake(ws, wakes);
  const atStart = found && ws.slice(0, found.at).every((x) => GREETINGS.has(x.w));
  if (!found || (!atStart && ws.length > MENTION_MAX_WORDS)) return { wake: false, command: commandOf(ws), prompt: '' };

  const last = found.at + found.len - 1;
  let rest;
  let prompt;
  let where;
  if (atStart) {
    where = 'start';
    rest = ws.slice(last + 1);
    prompt = text.slice(ws[last].end).replace(LEAD, '').trim();
  } else if (last === ws.length - 1) {
    // «…, Ares»: el pedido es lo de antes; se conserva el signo de pregunta.
    where = 'end';
    rest = ws.slice(0, found.at);
    const before = text.slice(0, ws[found.at].start).replace(/[\s,;:…-]+$/u, '').trim();
    prompt = before && /\?/.test(text.slice(ws[last].end)) && !before.endsWith('?') ? `${before}?` : before;
  } else {
    where = 'middle';
    rest = ws.filter((_, i) => i < found.at || i > last);
    prompt = text.trim();
  }
  const command = commandOf(rest);
  return { wake: true, command, prompt: command ? '' : prompt, where };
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

/** ¿Whisper oyó la activación (al comienzo, exacta o mal escrita; o el nombre en una frase corta)? */
export function hasWake(text, opts = {}) {
  if (typeof text !== 'string' || !text.trim()) return false;
  return parseUtterance(text, opts).wake || fuzzyWakeEnd(text) >= 0;
}

/** Quita la palabra de activación del texto de Whisper. */
export function stripWake(text, opts = {}) {
  if (typeof text !== 'string') return '';
  const exact = locate(text, opts);
  const end = fuzzyWakeEnd(text);
  // «O de ares abrir…»: la grafía mal escrita al comienzo gana a un «ares» suelto en medio.
  if (exact.wake && !(exact.where === 'middle' && end >= 0)) return exact.prompt || (exact.command ? text.trim() : '');
  return end >= 0 ? text.slice(end).replace(LEAD, '').trim() : text.trim();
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
