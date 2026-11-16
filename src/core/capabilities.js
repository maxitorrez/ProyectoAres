// Capacidades de Ares (etapa 2): catálogo, tipo consulta/modificación, rutas
// sensibles, apps y scripts permitidos, y qué se puede confirmar por voz.
// Lógica pura; las acciones reales viven en src/main/capabilities-server.js.

import { win32 } from 'node:path';

export const MCP_PREFIX = 'mcp__ares__';

// level (decisión del Señor 2026-11-15): free = sin confirmación; confirm = «Confirmo» o clic;
// click = solo clic. Una acción nueva es una entrada nueva aquí + su validación en actions.js.
export const CAPABILITIES = Object.freeze([
  { name: 'listar_apps', kind: 'query', level: 'free', description: 'Lista las aplicaciones que Ares puede abrir (catálogo permitido).' },
  { name: 'listar_scripts', kind: 'query', level: 'free', description: 'Lista los scripts de automatización disponibles en la carpeta de scripts de Ares.' },
  { name: 'info_sistema', kind: 'query', level: 'free', description: 'Datos del equipo: nombre, hora local, memoria libre y tiempo encendido.' },
  { name: 'abrir_app', kind: 'modify', level: 'free', description: 'Abre una aplicación del catálogo permitido por su nombre (ver listar_apps).' },
  { name: 'abrir_ruta', kind: 'modify', level: 'free', description: 'Abre una carpeta o un documento con su programa predeterminado. Ruta absoluta; no abre ejecutables ni rutas sensibles.' },
  { name: 'ejecutar_script', kind: 'modify', level: 'click', description: 'Ejecuta un script de la carpeta de scripts de Ares (ver listar_scripts), con argumentos simples opcionales.' },
  { name: 'abrir_web', kind: 'modify', level: 'free', description: 'Abre un sitio web (solo http/https) en el navegador predeterminado.' },
  { name: 'buscar_web', kind: 'modify', level: 'free', description: 'Abre una búsqueda de Google con la consulta dada.' },
  { name: 'musica', kind: 'modify', level: 'free', description: 'Busca la canción o artista en YouTube y abre el primer resultado reproduciéndose.' },
  { name: 'buscar_archivo', kind: 'query', level: 'free', description: 'Busca archivos o carpetas por nombre dentro de las carpetas del Señor (Escritorio, Documentos, Descargas, Música, Imágenes, Videos y P:\\).' },
  { name: 'crear_carpeta', kind: 'modify', level: 'confirm', description: 'Crea una carpeta nueva dentro de las carpetas permitidas.' },
  { name: 'copiar', kind: 'modify', level: 'confirm', description: 'Copia un archivo o carpeta a otra carpeta permitida, sin sobrescribir.' },
  { name: 'mover', kind: 'modify', level: 'confirm', description: 'Mueve un archivo o carpeta a otra carpeta permitida, sin sobrescribir.' },
  { name: 'borrar', kind: 'modify', level: 'click', description: 'Manda un archivo o carpeta a la papelera de reciclaje (nunca borrado definitivo).' },
  { name: 'cerrar_app', kind: 'modify', level: 'click', description: 'Cierra un programa conocido (como pulsar la X: si hay algo sin guardar, el programa pregunta).' },
]);

const byName = new Map(CAPABILITIES.map((c) => [c.name, c]));

export function capabilityKind(toolName) {
  if (typeof toolName !== 'string' || !toolName.startsWith(MCP_PREFIX)) return null;
  return byName.get(toolName.slice(MCP_PREFIX.length))?.kind ?? null;
}

/** Nivel de permiso de una acción, por nombre MCP (`mcp__ares__x`) o corto (`x`). */
export function capabilityLevel(name) {
  if (typeof name !== 'string') return null;
  if (name.startsWith('mcp__') && !name.startsWith(MCP_PREFIX)) return null;
  return byName.get(name.startsWith(MCP_PREFIX) ? name.slice(MCP_PREFIX.length) : name)?.level ?? null;
}

/* ---------- Rutas sensibles ---------- */

// Windows ignora puntos y espacios al final de cada tramo ("C:\Windows." = "C:\Windows"):
// se quitan antes de comparar para que no esquiven el bloqueo.
export const normalizeWinPath = (p) => norm(p);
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
  // Instaladas en el equipo del Señor (Get-StartApps, 2026-11-16): se abren por AppID con
  // `explorer.exe shell:AppsFolder\<AppID>`. Spotify no está instalado: se suma cuando lo esté.
  ...appx(['whatsapp'], '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App', 'WhatsApp'),
  ...appx(['teams', 'microsoft teams'], 'MSTeams_8wekyb3d8bbwe!MSTeams', 'Microsoft Teams'),
  ...appx(['zoom'], 'zoom.us.Zoom Video Meetings', 'Zoom'),
  ...appx(['outlook'], 'Microsoft.OutlookForWindows_8wekyb3d8bbwe!Microsoft.OutlookforWindows', 'Outlook'),
  ...appx(['terminal'], 'Microsoft.WindowsTerminal_8wekyb3d8bbwe!App', 'Terminal'),
  ...appx(['microsoft store', 'tienda'], 'Microsoft.WindowsStore_8wekyb3d8bbwe!App', 'Microsoft Store'),
  ...appx(['reloj', 'alarmas'], 'Microsoft.WindowsAlarms_8wekyb3d8bbwe!App', 'Reloj'),
  ...appx(['camara'], 'Microsoft.WindowsCamera_8wekyb3d8bbwe!App', 'Cámara'),
  ...appx(['recortes', 'herramienta recortes'], 'Microsoft.ScreenSketch_8wekyb3d8bbwe!App', 'Herramienta Recortes'),
  ...appx(['chrome', 'google chrome'], 'Chrome', 'Google Chrome'),
  ...appx(['edge', 'microsoft edge'], 'MSEdge', 'Microsoft Edge'),
});

function appx(names, target, label) {
  return Object.fromEntries(names.map((n) => [n, { type: 'appx', target, label }]));
}

// AppID de Windows: letras, números, punto, guion, guion bajo, espacio, llaves y un «!» opcional.
// Nada de comillas, barras, & ni |: el valor viaja como argumento de explorer.exe.
const APPX_ID = /^[\w.{} -]+(![\w.]+)?$/;
export const isAppxId = (id) => typeof id === 'string' && id.length <= 200 && APPX_ID.test(id) && !/\.\./.test(id);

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
    default: {
      // Acciones propias: «Confirmo» vale salvo en las de solo clic (borrar, cerrar, scripts).
      if (!toolName.startsWith(MCP_PREFIX)) return false;
      const level = capabilityLevel(toolName);
      return level === 'free' || level === 'confirm';
    }
  }
}
