import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { createTts, pcmToWav } from '../src/main/tts.js';

// Proceso falso de piper: guarda lo escrito por stdin y responde con PCM.
function fakeSpawn({ pcm = Buffer.from([1, 0, 2, 0]), code = 0, hang = false, error } = {}) {
  const calls = [];
  const spawnFn = vi.fn((cmd, args, opts) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    const written = [];
    child.stdin = { write: (b) => written.push(Buffer.from(b)), end: () => {
      if (error) { setTimeout(() => child.emit('error', error), 0); return; }
      if (hang) return;
      setTimeout(() => { child.stdout.emit('data', pcm); child.emit('close', code); }, 0);
    } };
    child.killed = false;
    child.kill = vi.fn(() => { child.killed = true; setTimeout(() => child.emit('close', null), 0); });
    calls.push({ cmd, args, opts, written, child });
    return child;
  });
  return { spawnFn, calls };
}

const base = { piperExe: 'C:/m/piper/piper.exe', modelPath: 'C:/m/voices/v.onnx', sampleRate: 22050, exists: () => true };

describe('pcmToWav', () => {
  it('TT-01 arma una cabecera WAV PCM 16-bit mono válida', () => {
    const wav = pcmToWav(Buffer.alloc(100), 22050);
    expect(wav.length).toBe(144);
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt32LE(4)).toBe(136);
    expect(wav.readUInt16LE(22)).toBe(1); // mono
    expect(wav.readUInt32LE(24)).toBe(22050);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40)).toBe(100);
  });
});

describe('tts con Piper (CA13, CA14)', () => {
  it('TT-02 lanza piper sin shell, con el modelo, salida cruda y la velocidad pedida', async () => {
    const { spawnFn, calls } = fakeSpawn();
    const tts = createTts({ ...base, spawnFn });
    await tts.synthesize('Hola, Señor.', { lengthScale: 1.25 });
    const { cmd, args, opts } = calls[0];
    expect(cmd).toBe(base.piperExe);
    expect(args).toEqual(expect.arrayContaining(['--model', base.modelPath, '--output_raw', '--length_scale', '1.25']));
    expect(opts.shell).not.toBe(true);
    expect(opts.windowsHide).toBe(true);
  });

  it('TT-13 por pedido se elige otra voz (modelo y hablante) y su frecuencia', async () => {
    const { spawnFn, calls } = fakeSpawn({ pcm: Buffer.from([1, 0, 2, 0]) });
    const tts = createTts({ ...base, spawnFn });
    const wav = await tts.synthesize('Hola.', { modelPath: 'D:\\v\\otra.onnx', speaker: 0, sampleRate: 16000 });
    expect(calls[0].args).toEqual(expect.arrayContaining(['--model', 'D:\\v\\otra.onnx', '--speaker', '0']));
    expect(wav.readUInt32LE(24)).toBe(16000);
  });

  it('TT-14 aplica el efecto de la voz al PCM antes de armar el WAV', async () => {
    const { spawnFn } = fakeSpawn({ pcm: Buffer.from([9, 9, 8, 8]) });
    const effect = (p) => Buffer.concat([p, Buffer.from([7, 7])]);
    const wav = await createTts({ ...base, spawnFn }).synthesize('Hola.', { effect });
    expect([...wav.subarray(44)]).toEqual([9, 9, 8, 8, 7, 7]);
  });

  it('TT-15 sin --speaker cuando la voz tiene un solo hablante', async () => {
    const { spawnFn, calls } = fakeSpawn();
    await createTts({ ...base, spawnFn }).synthesize('Hola.');
    expect(calls[0].args).not.toContain('--speaker');
  });

  it('TT-03 el texto va por stdin en UTF-8 (acentos y ñ intactos)', async () => {
    const { spawnFn, calls } = fakeSpawn();
    await createTts({ ...base, spawnFn }).synthesize('Señor, ¿acción?');
    expect(Buffer.concat(calls[0].written).toString('utf8')).toBe('Señor, ¿acción?\n');
  });

  it('TT-04 devuelve un WAV con el PCM recibido', async () => {
    const { spawnFn } = fakeSpawn({ pcm: Buffer.from([9, 9, 8, 8]) });
    const wav = await createTts({ ...base, spawnFn }).synthesize('Hola.');
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect([...wav.subarray(44)]).toEqual([9, 9, 8, 8]);
  });

  it('TT-05 texto vacío devuelve null sin lanzar procesos', async () => {
    const { spawnFn } = fakeSpawn();
    const tts = createTts({ ...base, spawnFn });
    expect(await tts.synthesize('   ')).toBeNull();
    expect(await tts.synthesize(undefined)).toBeNull();
    expect(spawnFn).not.toHaveBeenCalled();
  });

  it('TT-06 un texto enorme se recorta antes de enviarlo', async () => {
    const { spawnFn, calls } = fakeSpawn();
    await createTts({ ...base, spawnFn, maxChars: 50 }).synthesize('a'.repeat(5000));
    expect(Buffer.concat(calls[0].written).toString('utf8').length).toBeLessThanOrEqual(51);
  });

  it('TT-07 los saltos de línea del texto no parten el pedido en varios', async () => {
    const { spawnFn, calls } = fakeSpawn();
    await createTts({ ...base, spawnFn }).synthesize('uno\ndos\r\ntres');
    expect(Buffer.concat(calls[0].written).toString('utf8')).toBe('uno dos tres\n');
  });

  it('TT-08 si piper o la voz no existen, available() es false y synthesize falla con mensaje claro', async () => {
    const { spawnFn } = fakeSpawn();
    const tts = createTts({ ...base, spawnFn, exists: () => false });
    expect(tts.available()).toBe(false);
    await expect(tts.synthesize('Hola.')).rejects.toThrow(/Piper no está instalado/);
    expect(spawnFn).not.toHaveBeenCalled();
  });

  it('TT-09 código de salida distinto de 0 → error', async () => {
    const { spawnFn } = fakeSpawn({ code: 3 });
    await expect(createTts({ ...base, spawnFn }).synthesize('Hola.')).rejects.toThrow(/piper terminó con código 3/);
  });

  it('TT-10 error al lanzar el proceso → error', async () => {
    const { spawnFn } = fakeSpawn({ error: new Error('ENOENT') });
    await expect(createTts({ ...base, spawnFn }).synthesize('Hola.')).rejects.toThrow(/ENOENT/);
  });

  it('TT-11 si piper se cuelga, se corta por tiempo', async () => {
    const { spawnFn, calls } = fakeSpawn({ hang: true });
    await expect(createTts({ ...base, spawnFn, timeoutMs: 20 }).synthesize('Hola.')).rejects.toThrow(/tiempo/);
    expect(calls[0].child.kill).toHaveBeenCalled();
  });

  it('TT-12 stop() mata las síntesis en curso y estas se resuelven como canceladas (null)', async () => {
    const { spawnFn, calls } = fakeSpawn({ hang: true });
    const tts = createTts({ ...base, spawnFn });
    const p = tts.synthesize('Hola.');
    tts.stop();
    expect(calls[0].child.kill).toHaveBeenCalled();
    expect(await p).toBeNull();
  });
});
