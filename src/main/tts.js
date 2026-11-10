// Voz de Ares con Piper (TTS local, gratuito, sin conexión).
// Se lanza piper.exe por frase, sin shell; el texto va por stdin y el audio
// vuelve como PCM crudo, que se envuelve en WAV para el renderer.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

export function pcmToWav(pcm, sampleRate) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // tamaño del bloque fmt
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // bytes por segundo
  header.writeUInt16LE(2, 32); // bytes por muestra
  header.writeUInt16LE(16, 34); // bits por muestra
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function createTts({
  piperExe, modelPath, sampleRate = 22050,
  spawnFn = spawn, exists = existsSync, timeoutMs = 20_000, maxChars = 600,
}) {
  const running = new Set(); // { child, cancel }

  const available = (model = modelPath) => Boolean(piperExe && model && exists(piperExe) && exists(model));

  // Por pedido se puede elegir otra voz: modelo, hablante, frecuencia y efecto sobre el PCM.
  function synthesize(text, {
    lengthScale = 1, modelPath: model = modelPath, speaker, sampleRate: rate = sampleRate, effect,
  } = {}) {
    const clean = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, maxChars) : '';
    if (!clean) return Promise.resolve(null);
    if (!available(model)) return Promise.reject(new Error('Piper no está instalado (falta piper.exe o la voz).'));

    const args = ['--model', model, '--output_raw', '--length_scale', String(lengthScale)];
    if (Number.isInteger(speaker) && speaker >= 0) args.push('--speaker', String(speaker));
    return new Promise((resolve, reject) => {
      const child = spawnFn(piperExe, args, {
        windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      });
      const chunks = [];
      let settled = false;
      const job = { child, cancelled: false };
      running.add(job);
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        running.delete(job);
        fn(value);
      };
      const timer = setTimeout(() => {
        child.kill();
        finish(reject, new Error('piper no respondió a tiempo'));
      }, timeoutMs);

      child.stdout.on('data', (b) => chunks.push(Buffer.from(b)));
      child.stderr?.on('data', () => {}); // vaciar para que no se bloquee
      child.on('error', (err) => finish(reject, err));
      child.on('close', (code) => {
        if (job.cancelled) finish(resolve, null);
        else if (code !== 0) finish(reject, new Error(`piper terminó con código ${code}`));
        else {
          const pcm = Buffer.concat(chunks);
          try { finish(resolve, pcmToWav(effect ? effect(pcm, rate) : pcm, rate)); } catch (err) { finish(reject, err); }
        }
      });
      child.stdin.write(Buffer.from(`${clean}\n`, 'utf8'));
      child.stdin.end();
    });
  }

  function stop() {
    for (const job of running) {
      job.cancelled = true;
      job.child.kill();
    }
  }

  return { available, synthesize, stop };
}
