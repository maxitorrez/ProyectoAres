// Escucha autónoma: qué hacer con el micrófono según el modo y el estado real del equipo.
// Lógica pura; el renderer la aplica al abrir, en cada cambio de dispositivos y cuando
// la pista de audio termina (micrófono desconectado o cambiado en Windows).

/** 'start' | 'restart' | 'stop' | 'none' */
export function micAction({ mode, wakeAvailable, recording, listening, hasMic, trackLive, devicesChanged = false }) {
  if (recording) return 'none'; // el 🎤 manda mientras graba
  const wanted = mode === 'wake' && wakeAvailable && hasMic;
  if (!wanted) return listening ? 'stop' : 'none';
  if (!listening) return 'start';
  // Se escuchan todos los micrófonos (2026-11-16): uno nuevo o uno que se fue obliga a reengancharse.
  return trackLive && !devicesChanged ? 'none' : 'restart';
}

/** El 🎤 solo hace falta para pulsar y hablar; con la escucha automática no se muestra. */
export const showMicButton = (mode) => mode === 'push';

export function hasAudioInput(devices) {
  return Array.isArray(devices) && devices.some((d) => d?.kind === 'audioinput');
}
