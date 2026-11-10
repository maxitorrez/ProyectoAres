import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { createKws, floatToPcm16 } from '../src/main/kws.js';

// Proceso de Python simulado: responde una línea JSON por pedido enmarcado.
function fakePython({ ready = { ready: true, missing: [] }, reply = (pcm) => ({ text: `n${pcm.length}` }), silent = false, crash = false } = {}) {
  const children = [];
  const spawnFn = vi.fn((cmd, args, opts) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdout.setEncoding = () => {};
    let buf = Buffer.alloc(0);
    child.written = [];
    child.stdin = {
      write: (b) => {
        buf = Buffer.concat([buf, Buffer.from(b)]);
        while (buf.length >= 4) {
          const n = buf.readUInt32LE(0);
          if (buf.length < 4 + n) break;
          const pcm = buf.subarray(4, 4 + n);
          buf = buf.subarray(4 + n);
          child.written.push(pcm);
          if (n === 0) continue;
          if (crash) { setTimeout(() => child.emit('close', 1), 0); continue; }
          if (!silent) setTimeout(() => child.stdout.emit('data', `${JSON.stringify(reply(pcm))}\n`), 0);
        }
        return true;
      },
      end: vi.fn(),
    };
    child.kill = vi.fn(() => setTimeout(() => child.emit('close', null), 0));
    setTimeout(() => child.stdout.emit('data', `${JSON.stringify(ready)}\n`), 0);
    children.push({ cmd, args, opts, child });
    return child;
  });
  return { spawnFn, children };
}

const base = { pythonExe: 'C:/m/vosk-env/Scripts/python.exe', script: 'C:/p/vosk_kws.py', modelDir: 'C:/m/vosk-model', grammar: ['ares', '[unk]'], exists: () => true };

describe('kws (Vosk)', () => {
  it('KW-01 lanza Python aislado, sin shell, con modelo y gramática', async () => {
    const { spawnFn, children } = fakePython();
    const kws = createKws({ ...base, spawnFn });
    expect(await kws.start()).toEqual({ ready: true, missing: [] });
    const { cmd, args, opts } = children[0];
    expect(cmd).toBe(base.pythonExe);
    expect(args).toEqual(['-I', base.script, base.modelDir, JSON.stringify(base.grammar)]);
    expect(opts).toMatchObject({ windowsHide: true });
    expect(opts.shell).toBeFalsy();
  });

  it('KW-02 recognize envía PCM enmarcado y devuelve el texto', async () => {
    const { spawnFn, children } = fakePython();
    const kws = createKws({ ...base, spawnFn });
    const pcm = Buffer.alloc(3200);
    expect(await kws.recognize(pcm)).toBe('n3200');
    expect(children[0].child.written[0].length).toBe(3200);
  });

  it('KW-03 los pedidos se responden en orden', async () => {
    const { spawnFn } = fakePython();
    const kws = createKws({ ...base, spawnFn });
    const r = await Promise.all([kws.recognize(Buffer.alloc(2)), kws.recognize(Buffer.alloc(4)), kws.recognize(Buffer.alloc(6))]);
    expect(r).toEqual(['n2', 'n4', 'n6']);
    expect(spawnFn).toHaveBeenCalledTimes(1);
  });

  it('KW-04 sin Python o sin modelo no está disponible y no lanza procesos', async () => {
    const { spawnFn } = fakePython();
    const kws = createKws({ ...base, spawnFn, exists: (p) => p !== base.modelDir });
    expect(kws.available()).toBe(false);
    await expect(kws.recognize(Buffer.alloc(2))).rejects.toThrow(/Vosk/);
    expect(spawnFn).not.toHaveBeenCalled();
  });

  it('KW-05 si el proceso no responde a tiempo, falla y se reinicia en el próximo pedido', async () => {
    const { spawnFn, children } = fakePython({ silent: true });
    const kws = createKws({ ...base, spawnFn, timeoutMs: 30 });
    await expect(kws.recognize(Buffer.alloc(2))).rejects.toThrow(/tiempo/);
    expect(children[0].child.kill).toHaveBeenCalled();
    await expect(kws.recognize(Buffer.alloc(2))).rejects.toThrow();
    expect(spawnFn).toHaveBeenCalledTimes(2);
  });

  it('KW-06 si el proceso se cae, los pedidos pendientes fallan', async () => {
    const { spawnFn } = fakePython({ crash: true });
    const kws = createKws({ ...base, spawnFn });
    await expect(kws.recognize(Buffer.alloc(2))).rejects.toThrow(/terminó/);
  });

  it('KW-07 stop cierra el proceso con el marco vacío', async () => {
    const { spawnFn, children } = fakePython();
    const kws = createKws({ ...base, spawnFn });
    await kws.start();
    kws.stop();
    const w = children[0].child.written;
    expect(w.at(-1).length).toBe(0);
  });

  it('KW-08 floatToPcm16 convierte y satura', () => {
    const b = floatToPcm16(Float32Array.from([0, 1, -1, 2, -2, 0.5]));
    expect(b.length).toBe(12);
    expect([0, 1, 2, 3, 4, 5].map((i) => b.readInt16LE(i * 2))).toEqual([0, 32767, -32767, 32767, -32767, 16384]);
  });
});
