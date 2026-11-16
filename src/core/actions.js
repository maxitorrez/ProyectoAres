// Validación del catálogo de acciones de Ares (evolución, etapa 1 — 2026-11-15).
// Lógica pura: normaliza y rechaza parámetros antes de que nada se ejecute. Lo usan el
// ejecutor local (pedidos interpretados por Ollama o por reglas) y las herramientas MCP de Claude.
// Las rutas se revisan de nuevo con realpath en el ejecutor (un enlace puede apuntar afuera).

import { win32 } from 'node:path';
import { CAPABILITIES, resolveApp, blockedReason, isSensitivePath, normalizeWinPath } from './capabilities.js';

const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const stripQuotes = (s) => s.trim().replace(/^["'«“](.*)["'»”]$/s, '$1').trim();

/* ---------- Carpetas permitidas (decisión del Señor: las suyas + P:\) ---------- */

/** Lista de raíces normalizadas a partir de las carpetas del usuario y raíces extra. */
export function buildRoots(places = {}, extra = []) {
  return [...Object.values(places), ...extra].filter((p) => typeof p === 'string' && win32.isAbsolute(p));
}

const isDriveAbsolute = (s) => /^[a-z]:[\\/]/i.test(s) || /^[a-z]:$/i.test(s);

/** 'root' si es una raíz permitida, 'inside' si está dentro de una, null si no. */
export function isInsideRoots(p, roots = []) {
  if (typeof p !== 'string' || !p.trim()) return null;
  const s = p.trim();
  if (/^[\\/]{2}/.test(s) || !isDriveAbsolute(s)) return null;
  const full = normalizeWinPath(s);
  let best = null;
  for (const r of roots) {
    const root = normalizeWinPath(r);
    if (full === root) return 'root';
    const prefix = root.endsWith(':') ? `${root}\\` : `${root}\\`;
    if (full.startsWith(prefix)) best = 'inside';
  }
  return best;
}

const PLACE_ALIASES = [
  ['escritorio', ['escritorio', 'desktop']],
  ['documentos', ['documentos', 'mis documentos', 'documents']],
  ['descargas', ['descargas', 'downloads']],
  ['musica', ['musica', 'mi musica', 'music']],
  ['imagenes', ['imagenes', 'mis imagenes', 'fotos', 'pictures']],
  ['videos', ['videos', 'mis videos']],
];

/** «el escritorio», «documentos\facturas», «P:\x» → ruta absoluta, o null si no se reconoce. */
export function resolvePlace(text, places = {}) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const s = stripQuotes(text);
  if (isDriveAbsolute(s)) return s;
  const m = s.match(/^([^\\/]+?)(?:[\\/](.+))?$/);
  if (!m) return null;
  const head = fold(m[1]).replace(/^(en |a )?(el |la |los |las |mis |mi )?/, '').replace(/^carpeta (de )?/, '').trim();
  for (const [key, names] of PLACE_ALIASES) {
    if (names.includes(head) && places[key]) return m[2] ? win32.join(places[key], m[2]) : places[key];
  }
  return null;
}

const INVALID_SEGMENT = /[<>:"|?*\u0000-\u001f]/;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/** Valida una ruta de archivo: absoluta (o un lugar conocido), sin caracteres inválidos, no sensible y dentro de las permitidas. */
function checkPath(value, ctx, { allowRoot }) {
  if (typeof value !== 'string' || !value.trim()) return { error: 'falta', missing: true };
  const raw = stripQuotes(value);
  const path = isDriveAbsolute(raw) ? raw : resolvePlace(raw, ctx.places);
  if (!path) return { error: `«${raw.slice(0, 80)}» no es una ruta absoluta ni una carpeta conocida.` };
  if (/^[\\/]{2}/.test(path)) return { error: 'No se usan rutas de red.' };
  const segs = path.slice(3).split(/[\\/]/).filter(Boolean);
  if (segs.some((seg) => INVALID_SEGMENT.test(seg) || RESERVED.test(seg))) return { error: 'La ruta tiene caracteres o nombres que Windows no permite.' };
  if (isSensitivePath(path, { home: ctx.home })) return { error: 'Es una ruta sensible (sistema o credenciales); Ares no la toca.' };
  const where = isInsideRoots(path, ctx.roots);
  if (!where) return { error: 'Está fuera de las carpetas permitidas (Escritorio, Documentos, Descargas, Música, Imágenes, Videos y P:\\).' };
  if (where === 'root' && !allowRoot) return { error: 'No se opera sobre una carpeta principal entera.' };
  return { path: win32.normalize(path) };
}

/* ---------- Web ---------- */

/** URL http/https válida (un dominio suelto se completa con https://), o null. */
export function normalizeWebUrl(value) {
  if (typeof value !== 'string') return null;
  let s = stripQuotes(value);
  if (!s || /\s/.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
    if (!/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#].*)?$/.test(s)) return null;
    s = `https://${s}`;
  }
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password || !u.hostname.includes('.')) return null;
  return u.href;
}

export const googleSearchUrl = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
export const youtubeSearchUrl = (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
export function youtubeWatchUrl(id) {
  return typeof id === 'string' && /^[\w-]{11}$/.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
}

/* ---------- Cerrar programas ---------- */

// Nombre que dice el Señor → proceso. Solo se cierra lo que figura acá o en su catálogo de apps.
const CLOSABLE = {
  chrome: 'chrome.exe', 'google chrome': 'chrome.exe', edge: 'msedge.exe', 'microsoft edge': 'msedge.exe',
  firefox: 'firefox.exe', 'mozilla firefox': 'firefox.exe', opera: 'opera.exe', brave: 'brave.exe',
  spotify: 'Spotify.exe', discord: 'Discord.exe', telegram: 'Telegram.exe', whatsapp: 'WhatsApp.exe',
  zoom: 'Zoom.exe', teams: 'ms-teams.exe', steam: 'steam.exe', vlc: 'vlc.exe',
  word: 'WINWORD.EXE', excel: 'EXCEL.EXE', powerpoint: 'POWERPNT.EXE', outlook: 'OUTLOOK.EXE',
  obsidian: 'Obsidian.exe', 'visual studio code': 'Code.exe', vscode: 'Code.exe', 'vs code': 'Code.exe',
  'bloc de notas': 'notepad.exe', notepad: 'notepad.exe', calculadora: 'CalculatorApp.exe', paint: 'mspaint.exe',
};
// Nunca: el propio Ares, el escritorio de Windows ni procesos del sistema.
const NEVER_CLOSE = new Set(['explorer.exe', 'electron.exe', 'ares.exe', 'svchost.exe', 'winlogon.exe', 'csrss.exe',
  'lsass.exe', 'services.exe', 'smss.exe', 'wininit.exe', 'dwm.exe', 'system', 'taskmgr.exe', 'ollama.exe', 'claude.exe', 'node.exe']);

export function resolveClosable(name, apps = {}) {
  if (typeof name !== 'string' || !name.trim()) return null;
  const k = fold(stripQuotes(name)).replace(/^(el|la|los|las) /, '').replace(/^(el )?programa /, '');
  let image = Object.hasOwn(CLOSABLE, k) ? CLOSABLE[k] : null;
  if (!image) {
    const app = resolveApp(k, apps);
    if (app?.type === 'exe') image = win32.basename(app.target);
  }
  if (!image || !/^[\w .()-]+\.exe$/i.test(image) || NEVER_CLOSE.has(image.toLowerCase())) return null;
  return image;
}

/* ---------- Validación por acción ---------- */

const KNOWN = new Set(CAPABILITIES.map((c) => c.name));
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const fail = (reason, missing) => ({ ok: false, reason, ...(missing ? { missing } : {}) });
const MISSING_TEXT = { ruta: '¿Qué carpeta o archivo, Señor?', origen: '¿Qué archivo, Señor?', destino: '¿A qué carpeta, Señor?', consulta: '¿Qué busco, Señor?', nombre: '¿Cuál, Señor?', url: '¿Qué sitio, Señor?' };
export const missingQuestion = (param) => MISSING_TEXT[param] ?? '¿Me lo aclara, Señor?';

function pathParam(params, key, ctx, opts) {
  const r = checkPath(params[key], ctx, opts);
  if (r.missing) return { res: fail(missingQuestion(key), key) };
  if (r.error) return { res: fail(r.error) };
  return { path: r.path };
}

/**
 * Normaliza y valida los parámetros de una acción.
 * @returns {{ok:true, params:object} | {ok:false, reason:string, missing?:string}}
 */
export function validateAction(name, input, ctx = {}) {
  if (!KNOWN.has(name)) return fail(`Acción desconocida: ${String(name).slice(0, 40)}`);
  const p = input && typeof input === 'object' ? input : {};
  switch (name) {
    case 'listar_apps': case 'listar_scripts': case 'info_sistema':
      return { ok: true, params: {} };
    case 'abrir_app': {
      const nombre = str(p.nombre);
      if (!nombre) return fail(missingQuestion('nombre'), 'nombre');
      return resolveApp(nombre, ctx.apps ?? {}) ? { ok: true, params: { nombre } } : fail(`«${nombre.slice(0, 60)}» no está en la lista de aplicaciones permitidas.`);
    }
    case 'abrir_ruta': {
      const ruta = str(p.ruta);
      if (!ruta) return fail(missingQuestion('ruta'), 'ruta');
      const why = blockedReason(ruta, { home: ctx.home });
      return why ? fail(why) : { ok: true, params: { ruta } };
    }
    case 'ejecutar_script': {
      const nombre = str(p.nombre);
      if (!nombre) return fail(missingQuestion('nombre'), 'nombre');
      return { ok: true, params: { nombre, ...(Array.isArray(p.argumentos) ? { argumentos: p.argumentos } : {}) } };
    }
    case 'abrir_web': {
      if (!str(p.url)) return fail(missingQuestion('url'), 'url');
      const url = normalizeWebUrl(p.url);
      return url ? { ok: true, params: { url } } : fail('Solo abro sitios web (http o https).');
    }
    case 'buscar_web': case 'musica': {
      const consulta = str(p.consulta);
      if (!consulta) return fail(missingQuestion('consulta'), 'consulta');
      if (consulta.length > 200) return fail('La búsqueda es demasiado larga (máximo 200 caracteres).');
      return { ok: true, params: { consulta } };
    }
    case 'buscar_archivo': {
      const nombre = str(p.nombre);
      if (!nombre) return fail(missingQuestion('nombre'), 'nombre');
      if (nombre.length > 100 || /[\\/:*?"<>|]/.test(nombre) || nombre.includes('..')) return fail('El nombre a buscar no puede tener rutas ni comodines.');
      if (!str(p.carpeta)) return { ok: true, params: { nombre } };
      const c = pathParam(p, 'carpeta', ctx, { allowRoot: true });
      return c.res ?? { ok: true, params: { nombre, carpeta: c.path } };
    }
    case 'crear_carpeta': case 'borrar': {
      const r = pathParam(p, 'ruta', ctx, { allowRoot: false });
      return r.res ?? { ok: true, params: { ruta: r.path } };
    }
    case 'copiar': case 'mover': {
      const o = pathParam(p, 'origen', ctx, { allowRoot: false });
      if (o.res) return o.res;
      const d = pathParam(p, 'destino', ctx, { allowRoot: true });
      if (d.res) return d.res;
      const no = normalizeWinPath(o.path);
      const nd = normalizeWinPath(d.path);
      if (nd === no || nd.startsWith(`${no}\\`)) return fail('El destino no puede estar dentro de lo que se copia o mueve.');
      return { ok: true, params: { origen: o.path, destino: d.path } };
    }
    case 'cerrar_app': {
      const nombre = str(p.nombre);
      if (!nombre) return fail(missingQuestion('nombre'), 'nombre');
      const imagen = resolveClosable(nombre, ctx.apps ?? {});
      return imagen ? { ok: true, params: { nombre, imagen } } : fail(`No sé cerrar «${nombre.slice(0, 60)}» (solo programas conocidos o de su catálogo; nunca el sistema ni a mí mismo).`);
    }
    default:
      return fail(`Acción sin validación: ${name}`);
  }
}

/** Título y detalle para la burbuja de aprobación y el chat. */
export function describeAction(name, p = {}) {
  switch (name) {
    case 'crear_carpeta': return { title: 'Crear carpeta', detail: String(p.ruta ?? '') };
    case 'copiar': return { title: 'Copiar', detail: `${p.origen ?? ''}\n→ ${p.destino ?? ''}` };
    case 'mover': return { title: 'Mover', detail: `${p.origen ?? ''}\n→ ${p.destino ?? ''}` };
    case 'borrar': return { title: 'Mandar a la papelera', detail: String(p.ruta ?? '') };
    case 'cerrar_app': return { title: 'Cerrar programa', detail: `${p.nombre ?? ''}${p.imagen ? ` (${p.imagen})` : ''}` };
    case 'ejecutar_script': return { title: 'Ejecutar script', detail: [p.nombre ?? '', ...(p.argumentos ?? [])].join(' ') };
    case 'abrir_app': return { title: 'Abrir aplicación', detail: String(p.nombre ?? '') };
    case 'abrir_ruta': return { title: 'Abrir carpeta o documento', detail: String(p.ruta ?? '') };
    case 'abrir_web': return { title: 'Abrir sitio', detail: String(p.url ?? '') };
    case 'buscar_web': return { title: 'Buscar en Google', detail: String(p.consulta ?? '') };
    case 'musica': return { title: 'Poner música', detail: String(p.consulta ?? '') };
    case 'buscar_archivo': return { title: 'Buscar archivo', detail: `${p.nombre ?? ''}${p.carpeta ? ` en ${p.carpeta}` : ''}` };
    default: return { title: name, detail: '' };
  }
}
