// Capacidades de Ares (etapa 2): catálogo, tipo consulta/modificación, rutas
// sensibles, apps y scripts permitidos, y qué se puede confirmar por voz.
// Lógica pura; las acciones reales viven en src/main/capabilities-server.js.

import { win32 } from 'node:path';

export const MCP_PREFIX = 'mcp__ares__';

export const CAPABILITIES = Object.freeze([
  { name: 'listar_apps', kind: 'query', description: 'Lista las aplicaciones que Ares puede abrir (catálogo permitido).' },
  { name: 'listar_scripts', kind: 'query', description: 'Lista los scripts de automatización disponibles en la carpeta de scripts de Ares.' },
  { name: 'info_sistema', kind: 'query', description: 'Datos del equipo: nombre, hora local, memoria libre y tiempo encendido.' },
  { name: 'abrir_app', kind: 'modify', description: 'Abre una aplicación del catálogo permitido por su nombre (ver listar_apps).' },
  { name: 'abrir_ruta', kind: 'modify', description: 'Abre una carpeta o un documento con su programa predeterminado. Ruta absoluta; no abre ejecutables ni rutas sensibles.' },
  { name: 'ejecutar_script', kind: 'modify', description: 'Ejecuta un script de la carpeta de scripts de Ares (ver listar_scripts), con argumentos simples opcionales.' },
]);

const byName = new Map(CAPABILITIES.map((c) => [c.name, c]));

export function capabilityKind(toolName) {
  if (typeof toolName !== 'string' || !toolName.startsWith(MCP_PREFIX)) return null;
  return byName.get(toolName.slice(MCP_PREFIX.length))?.kind ?? null;
}

/* ---------- Rutas sensibles ---------- */

// Windows ignora puntos y espacios al final de cada tramo ("C:\Windows." = "C:\Windows"):
// se quitan antes de comparar para que no esquiven el bloqueo.
const norm = (p) => {
  const [root, ...rest] = win32.resolve(p).split('\\');
  const segs = rest.map((s) => s.replace(/[. ]+$/, '')).filter(Boolean);
  return [root, ...segs].join('\\').toLowerCase();
};
const under = (p, root) => p === root || p.startsWith(`${root}\\`);

const SYSTEM_ROOTS = ['c:\\windows', 'c:\\program files', 'c:\\program files (x86)', 'c:\\programdata', 'c:\\$recycle.bin', 'c:\\system volume information'];
const HOME_SECRETS = ['.ssh', '.aws', '.azure', '.gnupg', '.kube', '.docker', '.claude', '.config\\gcloud', 'appdata'];
const SECRET_NAMES = [
  /^\.env(\..*)?$/, /\.(pem|key|pfx|p12|kdbx|keystore|jks|ppk)$/, /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/,
  /credential/, /secret/, /password|contrase/, /^\.npmrc$/, /^\.netrc$/, /^\.git-credentials$/,
];
// Tipos que, abiertos con su programa predeterminado, ejecutan código o montan discos.
const EXECUTABLE = new RegExp('\\.(' + [
  'exe', 'com', 'bat', 'cmd', 'ps1', 'psm1', 'psd1', 'ps1xml', 'psc1', 'vbs', 'vbe', 'js', 'jse', 'ws', 'wsf', 'wsh',
  'msi', 'msp', 'mst', 'scr', 'lnk', 'url', 'website', 'reg', 'hta', 'cpl', 'msc', 'chm', 'jar', 'jnlp', 'xbap', 'pif',
  'application', 'appref-ms', 'scf', 'inf', 'py', 'pyw', 'pyz', 'settingcontent-ms', 'library-ms', 'search-ms',
  'searchconnector-ms', 'appx', 'appxbundle', 'msix', 'msixbundle', 'diagcab', 'iso', 'img', 'vhd', 'vhdx', 'xll',
  'gadget', 'dll', 'sys', 'ocx', 'theme', 'themepack', 'mde', 'ade',
].join('|') + ')$');

export function isSensitivePath(p, { home } = {}) {
  if (typeof p !== 'string' || !p.trim()) return true;
  const full = norm(p);
  if (SYSTEM_ROOTS.some((r) => under(full, r))) return true;
  if (home) {
    const h = norm(home);
    if (HOME_SECRETS.some((d) => under(full, `${h}\\${d}`))) return true;
  }
  const base = full.split('\\').pop();
  return SECRET_NAMES.some((re) => re.test(base));
}

/** Motivo por el que no se puede abrir una ruta, o null si se permite. */
export function blockedReason(p, ctx = {}) {
  if (typeof p !== 'string' || !p.trim()) return 'La ruta está vacía.';
  const s = p.trim();
  if (/^[\\/]{2}/.test(s)) return 'No se abren rutas de red.';
  if (!win32.isAbsolute(s) || !/^[a-z]:/i.test(s)) return 'La ruta debe ser absoluta (por ejemplo D:\\carpeta).';
  if (EXECUTABLE.test(norm(s).split('\\').pop())) return 'Es un ejecutable o acceso directo: use abrir_app o ejecutar_script.';
  if (isSensitivePath(s, ctx)) return 'Es una ruta sensible (sistema o credenciales); Ares no la abre.';
  return null;
}

/* ---------- Aplicaciones ---------- */

const key = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export const DEFAULT_APPS = Object.freeze({
  'bloc de notas': { type: 'exe', target: 'notepad.exe', label: 'Bloc de notas' },
  calculadora: { type: 'exe', target: 'calc.exe', label: 'Calculadora' },
  paint: { type: 'exe', target: 'mspaint.exe', label: 'Paint' },
  explorador: { type: 'exe', target: 'explorer.exe', label: 'Explorador de archivos' },
  configuracion: { type: 'uri', target: 'ms-settings:', label: 'Configuración de Windows' },
  obsidian: { type: 'uri', target: 'obsidian://open', label: 'Obsidian' },
  'visual studio code': { type: 'uri', target: 'vscode://', label: 'Visual Studio Code' },
  navegador: { type: 'uri', target: 'https://www.google.com', label: 'Navegador' },
});

export function resolveApp(name, apps) {
  if (typeof name !== 'string' || !name.trim()) return null;
  const k = key(name);
  return Object.hasOwn(apps, k) ? apps[k] : null;
}

/** Apps propias del Señor (config `apps`: nombre → ruta .exe absoluta). */
export function normalizeApps(input, { exists = () => true, ...ctx } = {}) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const [name, path] of Object.entries(input)) {
    if (typeof path !== 'string' || typeof name !== 'string') continue;
    const k = key(name);
    if (!k || k.length > 40 || k === '__proto__') continue;
    if (!win32.isAbsolute(path) || !/^[a-z]:/i.test(path) || !/\.exe$/i.test(path)) continue;
    if (isSensitivePath(path, ctx) && !/^c:\\program files( \(x86\))?\\/i.test(path)) continue;
    if (!exists(path)) continue;
    out[k] = { type: 'exe', target: path, label: name.trim() };
  }
  return out;
}

/* ---------- Scripts ---------- */

const RUNNERS = {
  '.ps1': (f) => ({ command: 'powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', f] }),
  '.cmd': (f) => ({ command: 'cmd.exe', args: ['/d', '/c', f] }),
  '.bat': (f) => ({ command: 'cmd.exe', args: ['/d', '/c', f] }),
  '.py': (f) => ({ command: 'python', args: ['-I', f] }),
  '.mjs': (f) => ({ command: 'node', args: [f] }),
};
export const SCRIPT_EXTENSIONS = Object.freeze(Object.keys(RUNNERS));
const SAFE_ARG = /^[\w áéíóúñÁÉÍÓÚÑüÜ.,:\\/+=@-]{0,200}$/;
const MAX_ARGS = 5;

export function resolveScript(name, args = [], { dir, listing }) {
  if (typeof name !== 'string' || !/^[\w][\w .-]{0,80}$/.test(name) || name.includes('..')) throw new Error('El nombre del script no es válido.');
  const ext = win32.extname(name).toLowerCase();
  if (!RUNNERS[ext]) throw new Error(`Ese tipo de archivo no se ejecuta (permitidos: ${SCRIPT_EXTENSIONS.join(', ')}).`);
  if (!listing.includes(name)) throw new Error(`El script ${name} no existe en la carpeta de scripts.`);
  const list = args == null ? [] : args;
  if (!Array.isArray(list) || list.length > MAX_ARGS) throw new Error(`Demasiados argumentos (máximo ${MAX_ARGS}).`);
  for (const a of list) {
    if (typeof a !== 'string' || !SAFE_ARG.test(a)) throw new Error(`El argumento ${JSON.stringify(String(a)).slice(0, 60)} tiene caracteres no permitidos.`);
  }
  const { command, args: base } = RUNNERS[ext](win32.join(dir, name));
  return { command, args: [...base, ...list] };
}

/* ---------- Aprobación por voz ---------- */
// "Confirmo" aprueba por voz, salvo borrar, sobrescribir o comandos del sistema (decisión 2026-11-06).

const VOICE_OK_MCP = new Set([`${MCP_PREFIX}abrir_app`, `${MCP_PREFIX}abrir_ruta`]);

export function voiceApprovable(toolName, input, { exists = () => true } = {}) {
  if (typeof toolName !== 'string' || !toolName) return false;
  if (/delete|remove|borrar|eliminar|rm\b/i.test(toolName)) return false;
  const i = input && typeof input === 'object' ? input : {};
  switch (toolName) {
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return true;
    case 'Write':
      return typeof i.file_path === 'string' && i.file_path.trim() !== '' && !exists(i.file_path);
    default:
      return VOICE_OK_MCP.has(toolName);
  }
}
