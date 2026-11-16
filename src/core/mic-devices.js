// Escucha por todos los micrófonos (pedido del Señor, 2026-11-16: «que tome cualquier dispositivo
// de entrada»). Lógica pura: qué dispositivos abrir y cómo atender una sola vez la frase que
// captan dos micrófonos a la vez.
import { rms } from './audio.js';

// Windows publica alias del predeterminado: abrirlos duplicaría un micrófono real.
const ALIASES = new Set(['default', 'communications']);

/** Micrófonos a escuchar: [{ deviceId, label }]. Sin ids reales (sin permiso aún), el predeterminado. */
export function listenDevices(devices) {
  if (!Array.isArray(devices)) return [];
  const inputs = devices.filter((d) => d?.kind === 'audioinput');
  if (!inputs.length) return [];
  const real = inputs.filter((d) => d.deviceId && !ALIASES.has(d.deviceId));
  if (!real.length) {
    const def = inputs.find((d) => d.deviceId === 'default');
    return [{ deviceId: 'default', label: def?.label ?? '' }];
  }
  const seen = new Set();
  const out = [];
  for (const d of real) {
    if (seen.has(d.deviceId)) continue;
    seen.add(d.deviceId);
    out.push({ deviceId: d.deviceId, label: d.label ?? '' });
  }
  return out;
}

export function sameDevices(a = [], b = []) {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}

/**
 * Junta las frases que llegan casi a la vez desde micrófonos distintos y entrega la más fuerte.
 * Frases del mismo micrófono nunca se funden (son pedidos distintos).
 */
export function createSegmentMerger({ windowMs = 500, onSegment, setTimer = (fn, ms) => setTimeout(fn, ms) }) {
  let pending = []; // [{ seg, device, level }] de la ventana abierta
  let queue = []; // ventanas cerradas por una repetición del mismo micrófono, en orden
  let generation = 0;

  function flush(gen) {
    if (gen !== generation) return;
    const group = queue.length ? queue.shift() : pending;
    if (group === pending) pending = [];
    if (!group.length) return;
    const best = group.reduce((a, b) => (b.level > a.level ? b : a));
    onSegment?.(best.seg, { device: best.device, level: best.level });
  }

  return {
    push(seg, device) {
      if (!(seg instanceof Float32Array) || !seg.length) return;
      const item = { seg, device, level: rms(seg) };
      if (pending.some((p) => p.device === device)) {
        // Otra frase del mismo micrófono: la ventana actual se cierra y empieza otra.
        queue.push(pending);
        pending = [item];
      } else {
        pending.push(item);
        if (pending.length > 1) return; // ya hay un temporizador para esta ventana
      }
      const gen = generation;
      setTimer(() => flush(gen), windowMs);
    },
    reset() {
      generation += 1;
      pending = [];
      queue = [];
    },
  };
}
