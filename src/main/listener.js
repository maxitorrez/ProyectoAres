// Escucha de Ares: Vosk (vocabulario cerrado) decide si una frase puede ser para Ares;
// solo entonces Whisper la transcribe y CONFIRMA. Las frases ajenas no se transcriben.
// Vosk descarta las palabras que no conoce, así que por sí solo convierte frases largas
// en órdenes ("…sería bueno…" → "seguí"); por eso nada vale sin la confirmación de Whisper.

import { routeKeywords, stripWake, hasWake, commandIn, isNoise } from '../core/voice-commands.js';
import { floatToPcm16 } from './kws.js';

const RATE = 16000;
const MAX_SECONDS = 30;
const NONE = Object.freeze({ type: 'none' });

function check(audio) {
  if (!(audio instanceof Float32Array)) throw new Error('Se esperaba audio (Float32Array a 16 kHz).');
  if (audio.length > MAX_SECONDS * RATE) throw new Error(`El audio es demasiado largo (máximo ${MAX_SECONDS} s).`);
}

// "Ares" dicho solo es tan corto que Whisper lo escribe mal ("Adios."). Si Vosk oyó la
// activación en un tramo corto, con 1–2 palabras y sin ser una orden, se acepta: solo deja
// a Ares esperando el pedido; lo largo (diálogo ajeno) sigue necesitando a Whisper.
const LONE_WAKE_MAX_SECONDS = 2;
function loneWake(audio, text, listen) {
  if (!text || audio.length > LONE_WAKE_MAX_SECONDS * RATE) return false;
  const n = (text.match(/[\p{L}\p{N}]+/gu) ?? []).length;
  return n >= 1 && n <= 2 && commandIn(text, listen) === null;
}

export function createListener({ kws, stt, getListen }) {
  async function whisper(audio) {
    const text = await stt.transcribe(audio);
    return isNoise(text) ? '' : text;
  }

  async function hear(audio, { followUp = false } = {}) {
    check(audio);
    if (followUp) {
      const text = await whisper(audio);
      return text ? { type: 'prompt', text } : { ...NONE };
    }
    const listen = getListen();
    const route = routeKeywords(await kws.recognize(floatToPcm16(audio)), listen);
    if (route.type === 'none') return route;
    const text = await whisper(audio);
    if (route.type === 'command') return commandIn(text, listen) === route.command ? route : { ...NONE };
    if (!hasWake(text, listen)) return loneWake(audio, text, listen) ? { type: 'wake' } : { ...NONE };
    const prompt = stripWake(text, listen);
    return prompt && !isNoise(prompt) ? { type: 'prompt', text: prompt } : { type: 'wake' };
  }

  async function transcribe(audio) {
    check(audio);
    return whisper(audio);
  }

  return { hear, transcribe };
}
