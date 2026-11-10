// Convierte las respuestas (markdown) en texto que suene bien en voz alta.
// Lógica pura: la usa el renderer antes de mandar cada frase a sintetizar.

export const MAX_SPOKEN_CHARS = 600;
const CODE_NOTICE = 'Le dejé el código en el chat.';
const REST_NOTICE = 'El resto está en el chat.';

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu;
const ENDS_SENTENCE = /[.!?…:;,]$/;

function inline(line) {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // imágenes
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // enlaces
    .replace(/\bhttps?:\/\/\S+?(?=[.,;:!?)]*(?:\s|$))/gi, 'el enlace')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])\*(?!\s)(.+?)\*(?=[^\w*]|$)/g, '$1$2')
    .replace(/(^|[^\w])_(?!\s)(.+?)_(?=[^\w]|$)/g, '$1$2')
    .replace(EMOJI, '')
    .replace(/[*_~#>|]/g, ' ');
}

function cleanLine(raw) {
  if (/^\s*\|?\s*:?-{2,}/.test(raw)) return ''; // separador de tabla
  let line = raw
    .replace(/^\s*#{1,6}\s+/, '')
    .replace(/^\s*>\s?/, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '');
  if (/^\s*\|.*\|\s*$/.test(line)) {
    line = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()).filter(Boolean).join(', ');
  }
  return inline(line).replace(/\s+/g, ' ').trim();
}

function truncate(text) {
  if (text.length <= MAX_SPOKEN_CHARS) return text;
  const head = text.slice(0, MAX_SPOKEN_CHARS);
  const end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '), head.lastIndexOf('… '));
  const cut = end > 0 ? head.slice(0, end + 1) : `${head.slice(0, head.lastIndexOf(' ')).trim()}.`;
  return `${cut} ${REST_NOTICE}`;
}

export function toSpeech(markdown) {
  if (typeof markdown !== 'string' || !markdown.trim()) return '';
  const withoutCode = markdown.replace(/```[\s\S]*?(?:```|$)/g, `\n${CODE_NOTICE}\n`);
  const lines = withoutCode.split(/\r?\n/).map(cleanLine).filter(Boolean);
  const text = lines
    .map((l, i) => (i < lines.length - 1 && !ENDS_SENTENCE.test(l) ? `${l}.` : l))
    .join(' ')
    .replace(/\s+([.,;:!?…])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return truncate(text);
}

function splitLong(piece, max) {
  const out = [];
  let rest = piece;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let at = window.lastIndexOf(', ');
    at = at > max / 3 ? at + 1 : window.lastIndexOf(' ');
    if (at <= 0) at = max;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Divide en frases para empezar a hablar antes y poder cortar en cualquier momento. */
export function splitSentences(text, max = 220) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const raw = text.match(/[^.!?…]+(?:[.!?…]+|$)/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  const merged = [];
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i].length <= 4 && i < raw.length - 1) raw[i + 1] = `${raw[i]} ${raw[i + 1]}`;
    else merged.push(raw[i]);
  }
  return merged.flatMap((s) => splitLong(s, max));
}
