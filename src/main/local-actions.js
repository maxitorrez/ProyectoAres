// Ejecutores de las acciones nuevas del catálogo (evolución, etapa 1 — 2026-11-15).
// Reciben parámetros YA validados (src/core/actions.js) y confinados por el ejecutor.
// Cada uno hace la acción y la VERIFICA: sin verificación no se declara hecha (§5.7).
// Sin shell en ningún caso.

import { stat, mkdir, cp, rename as fsRename, rm, readdir } from 'node:fs/promises';
import { win32 } from 'node:path';
import { googleSearchUrl, youtubeSearchUrl, youtubeWatchUrl } from '../core/actions.js';
import { isSensitivePath } from '../core/capabilities.js';

const done = (text, data) => ({ ok: true, verified: true, text, ...(data ? { data } : {}) });
const failed = (text, verified = undefined) => ({ ok: false, ...(verified === false ? { verified: false } : {}), text });
const exists = async (p) => { try { await stat(p); return true; } catch { return false; } };
const isDir = async (p) => { try { return (await stat(p)).isDirectory(); } catch { return false; } };
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const SKIP_DIRS = new Set(['node_modules', '.git', '$recycle.bin', 'appdata', '.venv', '__pycache__', 'system volume information']);
const MAX_RESULTS = 15;
const MAX_DEPTH = 6;
const MAX_DIRS = 5000;
const SEARCH_MS = 8000;

export function createLocalActions({
  openExternal, trashItem, execFile, ytDlp, roots = [], home,
  rename = fsRename, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now,
}) {
  /** Destino final al copiar o mover: dentro de la carpeta destino, con el mismo nombre. */
  async function target(origen, destino) {
    if (!(await exists(origen))) return { error: `El origen ${origen} no existe.` };
    if (!(await isDir(destino))) return { error: `La carpeta destino ${destino} no existe.` };
    const final = win32.join(destino, win32.basename(origen));
    if (await exists(final)) return { error: `Ya existe ${final}; no sobrescribo.` };
    return { final };
  }

  async function isRunning(imagen) {
    const { stdout = '' } = await execFile('tasklist', ['/FI', `IMAGENAME eq ${imagen}`, '/NH', '/FO', 'CSV'], { timeout: 10_000, windowsHide: true });
    return stdout.toLowerCase().includes(`"${imagen.toLowerCase()}"`);
  }

  return {
    async abrir_web({ url }) {
      await openExternal(url);
      return done(`Abrí ${url}.`);
    },

    async buscar_web({ consulta }) {
      await openExternal(googleSearchUrl(consulta));
      return done(`Busqué «${consulta}» en Google.`);
    },

    async musica({ consulta }) {
      let why = 'yt-dlp no está instalado';
      if (ytDlp) {
        try {
          const { stdout = '' } = await execFile(ytDlp, ['--get-id', '--no-warnings', '--no-playlist', '--', `ytsearch1:${consulta}`], { timeout: 25_000, windowsHide: true });
          const url = youtubeWatchUrl(stdout.trim().split(/\r?\n/)[0]);
          if (url) {
            await openExternal(url);
            return done(`Puse «${consulta}» en YouTube.`);
          }
          why = 'yt-dlp no devolvió un video válido';
        } catch (err) { why = err?.message ?? String(err); }
      }
      await openExternal(youtubeSearchUrl(consulta));
      return done(`Abrí la búsqueda de «${consulta}» en YouTube (no pude elegir la canción: ${String(why).slice(0, 120)}).`);
    },

    async buscar_archivo({ nombre, carpeta }) {
      const needle = fold(nombre);
      const found = [];
      const queue = (carpeta ? [carpeta] : roots).map((p) => ({ p, depth: 0 }));
      const deadline = now() + SEARCH_MS;
      let visited = 0;
      while (queue.length && found.length < MAX_RESULTS && visited < MAX_DIRS && now() < deadline) {
        const { p, depth } = queue.shift();
        visited++;
        let entries;
        try { entries = await readdir(p, { withFileTypes: true }); } catch { continue; }
        for (const e of entries) {
          if (e.isSymbolicLink()) continue; // nunca seguir enlaces ni uniones
          const full = win32.join(p, e.name);
          if (isSensitivePath(full, { home })) continue;
          if (fold(e.name).includes(needle)) {
            found.push(full);
            if (found.length >= MAX_RESULTS) break;
          }
          if (e.isDirectory() && depth < MAX_DEPTH && !SKIP_DIRS.has(e.name.toLowerCase()) && !e.name.startsWith('.')) queue.push({ p: full, depth: depth + 1 });
        }
      }
      if (!found.length) return { ok: true, verified: true, text: `No encontré nada llamado «${nombre}».`, data: [] };
      return done(`Encontré ${found.length}${found.length >= MAX_RESULTS ? ' (o más)' : ''}:\n${found.map((f) => `- ${f}`).join('\n')}`, found);
    },

    async crear_carpeta({ ruta }) {
      if (await exists(ruta)) return failed(`Ya existe ${ruta}.`);
      await mkdir(ruta, { recursive: true });
      return (await isDir(ruta)) ? done(`Creé la carpeta ${ruta}.`) : failed(`No pude confirmar que se creó ${ruta}.`, false);
    },

    async copiar({ origen, destino }) {
      const t = await target(origen, destino);
      if (t.error) return failed(t.error);
      await cp(origen, t.final, { recursive: true, errorOnExist: true, force: false });
      return (await exists(t.final)) ? done(`Copié ${origen} en ${destino}.`) : failed(`No pude confirmar la copia en ${t.final}.`, false);
    },

    async mover({ origen, destino }) {
      const t = await target(origen, destino);
      if (t.error) return failed(t.error);
      try {
        await rename(origen, t.final);
      } catch (err) {
        if (err?.code !== 'EXDEV') throw err;
        // Otra unidad: copiar, verificar la copia y recién entonces quitar el original.
        await cp(origen, t.final, { recursive: true, errorOnExist: true, force: false });
        if (!(await exists(t.final))) return failed(`No pude confirmar la copia en ${t.final}; el original quedó intacto.`, false);
        await rm(origen, { recursive: true, force: false });
      }
      const ok = (await exists(t.final)) && !(await exists(origen));
      return ok ? done(`Moví ${origen} a ${destino}.`) : failed(`No pude confirmar el movimiento a ${t.final}.`, false);
    },

    async borrar({ ruta }) {
      if (!(await exists(ruta))) return failed(`${ruta} no existe.`);
      await trashItem(ruta);
      return (await exists(ruta)) ? failed(`Windows no lo mandó a la papelera: ${ruta} sigue ahí.`, false) : done(`Mandé ${ruta} a la papelera.`);
    },

    async cerrar_app({ nombre, imagen }) {
      if (!(await isRunning(imagen))) return done(`${nombre} no estaba abierto.`);
      await execFile('taskkill', ['/IM', imagen], { timeout: 10_000, windowsHide: true }); // sin /F: como pulsar la X
      for (let i = 0; i < 10; i++) {
        if (!(await isRunning(imagen))) return done(`Cerré ${nombre}.`);
        await sleep(500);
      }
      return failed(`Le pedí a ${nombre} que se cierre pero sigue abierto (quizá pregunta si guardar).`, false);
    },
  };
}
