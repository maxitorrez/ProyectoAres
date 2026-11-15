// Buzón de errores de terminal: un archivo JSONL al que el gancho de PowerShell y el
// envoltorio `ares` agregan líneas. Sin puerto de red: solo procesos del propio usuario
// pueden escribirlo, y funciona aunque Ares arranque después.

import { existsSync, mkdirSync, writeFileSync, statSync, openSync, readSync, closeSync, truncateSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseInboxLine, isReportableFailure } from '../core/error-watch.js';

export function createErrorInbox({ file, onEntry, maxStartBytes = 1_000_000, intervalMs = 1000 }) {
  let offset = 0;
  let mtime = 0;
  let pending = Buffer.alloc(0);
  let timer = null;

  const deliver = (line) => {
    const entry = parseInboxLine(line);
    if (!entry || !isReportableFailure(entry)) return;
    try { onEntry(entry); } catch { /* un aviso fallido no frena los demás */ }
  };

  function start() {
    mkdirSync(dirname(file), { recursive: true });
    if (!existsSync(file)) writeFileSync(file, '');
    let st = statSync(file);
    if (st.size > maxStartBytes) { truncateSync(file, 0); st = statSync(file); }
    offset = st.size; // lo anterior al arranque ya no es noticia
    mtime = st.mtimeMs;
    pending = Buffer.alloc(0);
  }

  function check() {
    let st;
    try { st = statSync(file); } catch { offset = 0; mtime = 0; pending = Buffer.alloc(0); return; }
    // Vaciado o reescrito (mismo tamaño, otra fecha): volver a leer desde el comienzo.
    if (st.size < offset || (st.size === offset && st.mtimeMs !== mtime)) { offset = 0; pending = Buffer.alloc(0); }
    mtime = st.mtimeMs;
    if (st.size === offset) return;
    const len = st.size - offset;
    const buf = Buffer.alloc(len);
    let fd;
    try {
      fd = openSync(file, 'r');
      readSync(fd, buf, 0, len, offset);
    } catch { return; } finally { if (fd !== undefined) closeSync(fd); }
    offset = st.size;
    pending = Buffer.concat([pending, buf]);
    let nl;
    while ((nl = pending.indexOf(0x0a)) !== -1) {
      const line = pending.subarray(0, nl).toString('utf8').replace(/^﻿/, '').trim();
      pending = pending.subarray(nl + 1);
      if (line) deliver(line);
    }
    if (pending.length > 1_000_000) pending = Buffer.alloc(0); // una "línea" sin fin no es un registro
  }

  return {
    start,
    check,
    watch() { if (!timer) { timer = setInterval(check, intervalMs); timer.unref?.(); } },
    stop() { clearInterval(timer); timer = null; },
  };
}
