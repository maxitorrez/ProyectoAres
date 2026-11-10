// Detector de palabras clave con Vosk (vocabulario cerrado) en un proceso de
// Python aislado (venv fuera de OneDrive). Protocolo en src/main/kws/vosk_kws.py.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

export function floatToPcm16(f32) {
  const b = Buffer.alloc(f32.length * 2);
  for (let i = 0; i < f32.length; i++) {
    const v = Math.max(-1, Math.min(1, f32[i]));
    b.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  return b;
}

export function createKws({ pythonExe, script, modelDir, grammar, spawnFn = spawn, exists = existsSync, timeoutMs = 10_000 }) {
  let proc = null; // { child, ready: Promise, waiting: [] }

  const available = () => [pythonExe, script, modelDir].every((p) => p && exists(p));

  function kill(reason) {
    if (!proc) return;
    const p = proc;
    proc = null;
    for (const w of p.waiting.splice(0)) w.reject(new Error(reason));
    p.readyReject?.(new Error(reason));
    try { p.child.kill(); } catch { /* ya terminó */ }
  }

  function ensure() {
    if (proc) return proc;
    if (!available()) throw new Error('Vosk no está instalado (falta Python del entorno, el script o el modelo).');
    const child = spawnFn(pythonExe, ['-I', script, modelDir, JSON.stringify(grammar)], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    const p = { child, waiting: [], buf: '' };
    p.ready = new Promise((resolve, reject) => { p.readyResolve = resolve; p.readyReject = reject; });
    p.ready.catch(() => {});
    child.stdout.setEncoding?.('utf8');
    child.stdout.on('data', (d) => {
      p.buf += d;
      let i;
      while ((i = p.buf.indexOf('\n')) >= 0) {
        const line = p.buf.slice(0, i).trim();
        p.buf = p.buf.slice(i + 1);
        if (!line) continue;
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg.ready) { p.readyResolve({ ready: true, missing: msg.missing ?? [] }); p.readyReject = null; continue; }
        const w = p.waiting.shift();
        if (w) { clearTimeout(w.timer); w.resolve(typeof msg.text === 'string' ? msg.text : ''); }
      }
    });
    child.stderr?.on('data', () => {});
    child.on('error', (err) => { if (proc === p) kill(`Vosk no arrancó: ${err.message}`); });
    child.on('close', (code) => { if (proc === p) kill(`Vosk terminó (código ${code}).`); });
    proc = p;
    return p;
  }

  async function start() {
    return ensure().ready;
  }

  function recognize(pcm) {
    let p;
    try { p = ensure(); } catch (err) { return Promise.reject(err); }
    return new Promise((resolve, reject) => {
      const w = { resolve, reject };
      w.timer = setTimeout(() => {
        const i = p.waiting.indexOf(w);
        if (i >= 0) p.waiting.splice(i, 1);
        reject(new Error('Vosk no respondió a tiempo.'));
        if (proc === p) kill('Vosk reiniciado por demora.');
      }, timeoutMs);
      p.waiting.push(w);
      const head = Buffer.alloc(4);
      head.writeUInt32LE(pcm.length);
      p.child.stdin.write(Buffer.concat([head, pcm]));
    });
  }

  function stop() {
    if (!proc) return;
    try { proc.child.stdin.write(Buffer.alloc(4)); proc.child.stdin.end?.(); } catch { /* cerrado */ }
    const p = proc;
    proc = null;
    for (const w of p.waiting.splice(0)) { clearTimeout(w.timer); w.reject(new Error('Vosk detenido.')); }
  }

  return { available, start, recognize, stop };
}
