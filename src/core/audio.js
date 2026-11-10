// Audio del micrófono (etapas 3 y 4): conversión a 16 kHz para Whisper y un
// detector de voz por energía que corta frases. Lógica pura (corre en el renderer).

export function downsample(input, fromRate, toRate) {
  if (!(fromRate > 0) || !(toRate > 0) || toRate > fromRate) throw new Error(`Conversión de frecuencia inválida: ${fromRate} → ${toRate}`);
  if (fromRate === toRate) return Float32Array.from(input);
  const ratio = fromRate / toRate;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

export function rms(frame) {
  if (!frame?.length) return 0;
  let sum = 0;
  for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
  return Math.sqrt(sum / frame.length);
}

function concat(frames) {
  const total = frames.reduce((n, f) => n + f.length, 0);
  const out = new Float32Array(total);
  let o = 0;
  for (const f of frames) { out.set(f, o); o += f.length; }
  return out;
}

/**
 * Detector de voz: push(frame) devuelve un Float32Array con la frase completa
 * cuando termina (silencio de silenceMs o duración maxMs); si no, null.
 * El umbral se adapta al ruido de fondo (piso × factor, nunca menor que minThreshold).
 */
export function createVad({
  sampleRate = 16000, minSpeechMs = 250, silenceMs = 700, maxMs = 15_000, preRollMs = 300,
  minThreshold = 0.01, factor = 3,
} = {}) {
  let floor = null;
  let speaking = false;
  let frames = [];
  let preRoll = [];
  let preRollLen = 0;
  let voicedMs = 0;
  let silentMs = 0;
  let totalMs = 0;
  const preRollSamples = (preRollMs / 1000) * sampleRate;

  function reset() {
    speaking = false;
    frames = [];
    preRoll = [];
    preRollLen = 0;
    voicedMs = 0;
    silentMs = 0;
    totalMs = 0;
  }

  function finish() {
    const enough = voicedMs >= minSpeechMs;
    const seg = enough ? concat(frames) : null;
    frames = [];
    voicedMs = 0;
    silentMs = 0;
    totalMs = 0;
    return seg;
  }

  function push(frame) {
    if (!frame?.length) return null;
    const ms = (frame.length / sampleRate) * 1000;
    const e = rms(frame);
    if (floor === null) floor = e;
    const threshold = Math.max(minThreshold, floor * factor);
    const voiced = e > threshold;

    if (!speaking) {
      if (!voiced) {
        floor = floor * 0.95 + e * 0.05; // aprende el ruido solo en silencio
        preRoll.push(frame);
        preRollLen += frame.length;
        while (preRoll.length > 1 && preRollLen - preRoll[0].length >= preRollSamples) preRollLen -= preRoll.shift().length;
        return null;
      }
      speaking = true;
      frames = preRoll;
      totalMs = (preRollLen / sampleRate) * 1000;
      preRoll = [];
      preRollLen = 0;
    }

    frames.push(frame);
    totalMs += ms;
    if (voiced) { voicedMs += ms; silentMs = 0; } else silentMs += ms;

    if (silentMs >= silenceMs) {
      speaking = false;
      return finish();
    }
    if (totalMs >= maxMs) return finish(); // sigue hablando: arranca otro tramo
    return null;
  }

  return { push, reset, get speaking() { return speaking; } };
}
