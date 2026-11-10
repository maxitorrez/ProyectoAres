// Preferencias de voz de Ares. Lógica pura: valida lo que se guarda y lo que
// llega del renderer.

// lengthScale es el parámetro de Piper (mayor = más lento). webRate es para la
// voz de respaldo de Windows (speechSynthesis).
export const VOICE_RATES = Object.freeze([
  { id: 'slow', label: 'Lenta', lengthScale: 1.25, webRate: 0.85 },
  { id: 'normal', label: 'Normal', lengthScale: 1, webRate: 1 },
  { id: 'fast', label: 'Rápida', lengthScale: 0.8, webRate: 1.25 },
]);

// Timbres (2026-11-06): el Señor eligió la muestra 5 como principal y la 4 como alternativa.
// lengthScale se multiplica por el de la velocidad; con efecto, Piper habla `pitch` veces más
// rápido porque el remuestreo lo alarga al bajar el tono.
export const VOICE_TIMBRES = Object.freeze([
  { id: 'asistente', label: 'Asistente', title: 'Grave y pausada, con acabado de asistente de IA (España)', model: 'es_ES-davefx-medium', lengthScale: 1.05, effect: Object.freeze({ pitch: 0.9 }) },
  { id: 'sharvard', label: 'Sobria', title: 'Voz masculina natural (España)', model: 'es_ES-sharvard-medium', speaker: 0, lengthScale: 1.05, effect: null },
  { id: 'original', label: 'Original', title: 'La primera voz de Ares (México)', model: 'es_MX-ald-medium', lengthScale: 1, effect: null },
].map(Object.freeze));

export const DEFAULT_VOICE = Object.freeze({ enabled: true, rate: 'normal', volume: 0.8, timbre: 'asistente' });

const rates = new Map(VOICE_RATES.map((r) => [r.id, r]));
const timbres = new Map(VOICE_TIMBRES.map((t) => [t.id, t]));

export const timbreById = (id) => (typeof id === 'string' && timbres.has(id) ? timbres.get(id) : timbres.get(DEFAULT_VOICE.timbre));
const validTimbre = (v) => (typeof v === 'string' && timbres.has(v) ? v : undefined);

export const rateById = (id) => (typeof id === 'string' && rates.has(id) ? rates.get(id) : rates.get('normal'));

const validRate = (v) => (typeof v === 'string' && rates.has(v) ? v : undefined);
const validVolume = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined);
const validEnabled = (v) => (typeof v === 'boolean' ? v : undefined);

export function normalizeVoice(input, current = DEFAULT_VOICE) {
  const base = {
    enabled: validEnabled(current?.enabled) ?? DEFAULT_VOICE.enabled,
    rate: validRate(current?.rate) ?? DEFAULT_VOICE.rate,
    volume: validVolume(current?.volume) ?? DEFAULT_VOICE.volume,
    timbre: validTimbre(current?.timbre) ?? DEFAULT_VOICE.timbre,
  };
  if (!input || typeof input !== 'object') return base;
  return {
    enabled: validEnabled(input.enabled) ?? base.enabled,
    rate: validRate(input.rate) ?? base.rate,
    volume: validVolume(input.volume) ?? base.volume,
    timbre: validTimbre(input.timbre) ?? base.timbre,
  };
}
