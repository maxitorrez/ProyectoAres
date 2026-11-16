import { describe, it, expect } from 'vitest';
import { micAction, hasAudioInput, showMicButton } from '../src/core/mic-policy.js';

// Escucha autónoma (pedido del Señor, 2026-11-06): sin elegir nada, Ares escucha
// "Ares"/"Oye Ares" en cuanto hay un micrófono, y se reengancha si se cambia o desconecta.
const base = { mode: 'wake', wakeAvailable: true, recording: false, listening: false, hasMic: true, trackLive: false };

describe('mic-policy: escucha automática', () => {
  it('MP-01 con micrófono y modo "Oye Ares", empieza a escuchar solo', () => {
    expect(micAction(base)).toBe('start');
  });

  it('MP-02 ya escuchando con la pista viva: no hace nada', () => {
    expect(micAction({ ...base, listening: true, trackLive: true })).toBe('none');
  });

  it('MP-03 la pista murió (micrófono desconectado o cambiado): reabre con el nuevo predeterminado', () => {
    expect(micAction({ ...base, listening: true, trackLive: false })).toBe('restart');
  });

  it('MP-04 sin micrófono: deja de escuchar y espera a que se conecte uno', () => {
    expect(micAction({ ...base, hasMic: false })).toBe('none');
    expect(micAction({ ...base, hasMic: false, listening: true, trackLive: true })).toBe('stop');
  });

  it('MP-05 grabando con 🎤, apagado, pulsar para hablar o sin Vosk: no escucha de fondo', () => {
    expect(micAction({ ...base, recording: true })).toBe('none');
    expect(micAction({ ...base, mode: 'off', listening: true, trackLive: true })).toBe('stop');
    expect(micAction({ ...base, mode: 'push' })).toBe('none');
    expect(micAction({ ...base, wakeAvailable: false, listening: true, trackLive: true })).toBe('stop');
  });

  // Pedido del Señor (2026-11-06): con la escucha automática no debe verse ni marcarse el 🎤.
  it('MP-08 escuchando, si cambia el conjunto de micrófonos se reengancha a todos', () => {
    const base = { mode: 'wake', wakeAvailable: true, recording: false, hasMic: true, listening: true, trackLive: true };
    expect(micAction({ ...base, devicesChanged: true })).toBe('restart');
    expect(micAction({ ...base, devicesChanged: false })).toBe('none');
    expect(micAction({ ...base, listening: false, devicesChanged: true })).toBe('start');
  });

  it('MP-07 el botón 🎤 se ve solo en el modo «Pulsar 🎤»', () => {
    expect(showMicButton('wake')).toBe(false);
    expect(showMicButton('off')).toBe(false);
    expect(showMicButton('push')).toBe(true);
    expect(showMicButton(undefined)).toBe(false);
  });

  it('MP-06 hasAudioInput reconoce entradas de audio en enumerateDevices', () => {
    expect(hasAudioInput([{ kind: 'audiooutput' }, { kind: 'audioinput', deviceId: 'default' }])).toBe(true);
    expect(hasAudioInput([{ kind: 'audiooutput' }, { kind: 'videoinput' }])).toBe(false);
    expect(hasAudioInput(null)).toBe(false);
  });
});
