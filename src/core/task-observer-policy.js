// Opción 1 aprobada por el usuario (2026-11-05): dentro de Ares, Task Observer
// corre sin pedir permiso — pero SOLO si cada comando simple que se ejecutaría es
// una pieza conocida y todo efecto (escritura, carpeta nueva) queda dentro de
// <workspace>/skill-observations. Cualquier duda devuelve false (= pedir aprobación).
//
// El análisis imita a bash donde importa para la seguridad: comillas simples y dobles
// (con escapes dentro de las dobles), comentarios y heredocs. Lo que no se entiende
// con certeza (escapes fuera de comillas, heredoc sin comillas, <<<, sustituciones
// arbitrarias, variables desconocidas) se rechaza.

const ALLOWED_SCRIPTS = new Set([
  'skill-load.sh', 'session-start-scan.sh', 'new-observation.sh', 'bin-check.sh', 'diff-staged.sh',
]);
const READ_ONLY = new Set(['ls', 'cat', 'echo', 'printf', 'test', '[', 'true', 'date', 'wc', 'head', 'tail', 'grep', 'find', 'cd']);
const READ_EXTRA_RE = /^[a-z]:\/users\/[^/]+\/\.claude\/claude\.md$/; // Task Observer verifica su bloque de activación
const FIND_FORBIDDEN = new Set(['-exec', '-execdir', '-ok', '-okdir', '-delete', '-fprint', '-fprintf', '-fprint0', '-fls']);
const BLOCK_WORDS = new Set(['}', 'done', 'fi', 'do', '{', 'then', 'else']);
const DQ_ESCAPABLE = new Set(['$', '`', '"', '\\', '\n']);
const PLUGIN_ROOT_RE = /^[a-z]:\/users\/[^/]+\/\.claude\/plugins\/cache\/one-skill-to-rule-them-all\/task-observer\/[^/]+/;

const norm = (p) => String(p).replace(/\\/g, '/').replace(/^\/([a-z])\//i, '$1:/').replace(/\/+$/, '').toLowerCase();
const isPathLike = (v) => /^([a-z]:[\\/]|\/[a-z]\/)/i.test(v);
const hasDots = (p) => /(^|\/)\.\.?(\/|$)/.test(p);
const within = (p, root) => !hasDots(p) && (p === root || p.startsWith(`${root}/`));
const pluginRootOf = (p) => (!hasDots(p) && p.match(PLUGIN_ROOT_RE)?.[0]) || null;

function roots(workspace) {
  const ws = norm(workspace);
  return { ws, obs: `${ws}/skill-observations` };
}

/** Índice del ')' que cierra la sustitución que empieza en cmd[i] === '$' && cmd[i+1] === '('. -1 si no cierra. */
function substEnd(cmd, i) {
  let depth = 0;
  let q = null;
  for (let j = i + 1; j < cmd.length; j++) {
    const c = cmd[j];
    if (q === "'") { if (c === "'") q = null; continue; }
    if (q === '"') {
      if (c === '\\') { j++; continue; }
      if (c === '$' && cmd[j + 1] === '(') { const e = substEnd(cmd, j); if (e < 0) return -1; j = e; continue; }
      if (c === '"') q = null;
      continue;
    }
    if (c === '\\') { j++; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '(') depth++;
    else if (c === ')') { depth--; if (depth === 0) return j; }
  }
  return -1;
}

/** Un argumento con forma de ruta solo puede apuntar al vault, al plugin o al CLAUDE.md global. */
function readablePath(arg, r) {
  if (arg === '/dev/null') return true;
  if (!/^([a-z]:[\\/]|[\\/~])/i.test(arg) && !hasDots(arg)) return true; // no es ruta absoluta ni relativa con ..
  if (hasDots(norm(arg)) || arg.startsWith('~')) return false;
  const p = norm(arg);
  return within(p, r.ws) || Boolean(pluginRootOf(p)) || READ_EXTRA_RE.test(p);
}

/**
 * Lexer: divide por ; && || | y saltos de línea; respeta comillas (con escapes en las
 * dobles), quita comentarios y descarta cuerpos de heredoc con delimitador entrecomillado.
 * Devuelve [{ text, piped }] o null si algo no se puede analizar con certeza.
 */
function splitSegments(cmd) {
  const segs = [];
  let cur = '';
  let q = null;
  let piped = false;
  const heredocs = [];
  const push = (nextPiped) => { segs.push({ text: cur.trim(), piped: piped || nextPiped }); cur = ''; piped = nextPiped; };

  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q === "'") { if (c === "'") q = null; cur += c; continue; }
    if (q === '"') {
      if (c === '\\') { cur += c + (cmd[i + 1] ?? ''); i++; continue; }
      if (c === '$' && cmd[i + 1] === '(') {
        const e = substEnd(cmd, i);
        if (e < 0) return null;
        cur += cmd.slice(i, e + 1);
        i = e;
        continue;
      }
      if (c === '"') q = null;
      cur += c;
      continue;
    }
    if (c === '\\') return null; // escape fuera de comillas: no se admite
    if (c === '$' && cmd[i + 1] === '(') { // sustitución: se copia entera, se analiza después
      const e = substEnd(cmd, i);
      if (e < 0) return null;
      cur += cmd.slice(i, e + 1);
      i = e;
      continue;
    }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '#' && (cur === '' || /\s$/.test(cur))) {
      while (i + 1 < cmd.length && cmd[i + 1] !== '\n') i++;
      continue;
    }
    if (c === '<' && cmd[i + 1] === '<') {
      if (cmd[i + 2] === '<') return null; // here-string
      const m = cmd.slice(i + 2).match(/^(-?)\s*(['"])([A-Za-z_]\w*)\2/);
      if (!m) return null; // heredoc sin comillas: expandiría código
      heredocs.push({ tag: m[3], dash: m[1] === '-' });
      i += 1 + m[0].length;
      continue;
    }
    if (c === '\n') {
      push(false);
      for (const h of heredocs) {
        let found = false;
        while (i + 1 < cmd.length) {
          const start = i + 1;
          const nl = cmd.indexOf('\n', start);
          const end = nl === -1 ? cmd.length : nl;
          const line = cmd.slice(start, end);
          i = end;
          if ((h.dash ? line.replace(/^\t+/, '') : line) === h.tag) { found = true; break; }
          if (nl === -1) break;
        }
        if (!found) return null;
      }
      heredocs.length = 0;
      continue;
    }
    if (c === ';') { push(false); continue; }
    if (c === '&') {
      if (cmd[i + 1] === '&') { push(false); i++; continue; }
      if (cmd[i - 1] === '>') { cur += c; continue; } // 2>&1
      return null; // segundo plano
    }
    if (c === '|') {
      if (cmd[i + 1] === '|') { push(false); i++; continue; }
      if (!cur.trim()) return null;
      push(true);
      continue;
    }
    cur += c;
  }
  if (q || heredocs.length) return null;
  push(false);
  return segs.filter((s) => s.text);
}

/** Separa en palabras quitando comillas (escapes de bash dentro de comillas dobles). */
function tokenize(seg) {
  const out = [];
  let cur = '';
  let q = null;
  let has = false;
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (q === "'") { if (c === "'") q = null; else cur += c; continue; }
    if (q === '"') {
      if (c === '\\' && DQ_ESCAPABLE.has(seg[i + 1])) { cur += seg[++i]; continue; }
      if (c === '"') q = null; else cur += c;
      continue;
    }
    if (c === '"' || c === "'") { q = c; has = true; continue; }
    if (/\s/.test(c)) { if (has || cur) out.push(cur); cur = ''; has = false; continue; }
    cur += c;
  }
  if (has || cur) out.push(cur);
  return out;
}

/** Quita redirecciones permitidas (/dev/null, &1, o archivo dentro de skill-observations). */
function stripRedirects(tokens, r) {
  const words = [];
  for (let i = 0; i < tokens.length; i++) {
    const m = tokens[i].match(/^(\d?|&)(>>?)(.*)$/);
    if (!m) { words.push(tokens[i]); continue; }
    let target = m[3];
    if (!target) target = tokens[++i] ?? '';
    if (target === '/dev/null' || target === '&1' || target === '&2') continue;
    if (within(norm(target), r.obs)) continue;
    return null;
  }
  return words;
}

// Expande variables conocidas y las formas ${v:+x}, ${v:-x} y ${PWD##*/}. null si hay una desconocida.
function expand(str, vars) {
  let bad = false;
  const out = str
    .replace(/\$\{PWD##\*\/\}/g, 'cwd')
    .replace(/\$\{([A-Za-z_]\w*):([+-])([^}$`]*)\}/g, (_, n, op, w) => {
      if (!(n in vars)) { bad = true; return ''; }
      return op === '+' ? (vars[n] ? w : '') : (vars[n] || w);
    })
    .replace(/\$\{?([A-Za-z_]\w*)\}?/g, (_, n) => {
      if (!(n in vars)) { bad = true; return ''; }
      return vars[n];
    });
  return bad ? null : out;
}

/** Reemplaza cada $( … ) por X, verificando su contenido con la misma política (recursivo). */
function substitutions(seg, r, vars) {
  let out = '';
  let dq = false;
  for (let i = 0; i < seg.length; i++) {
    if (!dq && seg[i] === "'") { // comillas simples (fuera de dobles): literal
      const e = seg.indexOf("'", i + 1);
      if (e < 0) return null;
      out += seg.slice(i, e + 1);
      i = e;
      continue;
    }
    if (dq && seg[i] === '\\') { out += seg[i] + (seg[i + 1] ?? ''); i++; continue; }
    if (seg[i] === '"') { dq = !dq; out += seg[i]; continue; }
    if (seg[i] === '$' && seg[i + 1] === '(') {
      const e = substEnd(seg, i);
      if (e < 0 || !checkCommand(seg.slice(i + 2, e), r, { ...vars })) return null;
      out += 'X';
      i = e;
      continue;
    }
    out += seg[i];
  }
  return out;
}

const validValue = (val, r) => !/[$`]/.test(val) && (!isPathLike(val) || within(norm(val), r.ws) || Boolean(pluginRootOf(norm(val))));

const FILE_READERS = new Set(['ls', 'cat', 'wc', 'head', 'tail', 'grep', 'find', 'cd']);

export function isTaskObserverCommand(command, { workspace } = {}) {
  if (typeof command !== 'string' || !command.trim() || !workspace) return false;
  return checkCommand(command, roots(workspace), {});
}

function checkCommand(command, r, vars) {
  const segs = splitSegments(command);
  if (!segs || segs.length === 0) return false;
  if (segs.some((s) => /[`]|<\(|>\(/.test(s.text))) return false;

  let ran = 0;
  for (const { text, piped } of segs) {
    let seg = text;
    let m;
    while ((m = seg.match(/^(do|then|else|\{)\s+/))) seg = seg.slice(m[0].length).trim();
    if (BLOCK_WORDS.has(seg)) { if (piped) return false; continue; }
    if (piped && (/^for\s/.test(seg) || /^[A-Za-z_]\w*=/.test(seg))) return false;

    // for NOMBRE in palabras  (palabras literales, sin rutas con ..)
    if ((m = seg.match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+)$/))) {
      const words = m[2].trim().split(/\s+/);
      if (!words.every((w) => /^[A-Za-z0-9._/-]+$/.test(w) && !hasDots(w))) return false;
      vars[m[1]] = 'item';
      continue;
    }

    // NOMBRE="valor" | NOMBRE=   (rutas solo dentro del workspace o del plugin)
    if ((m = seg.match(/^([A-Za-z_]\w*)=(?:"([^"\\]*)"|)$/))) {
      const val = expand(m[2] ?? '', vars);
      if (val === null || !validValue(val, r)) return false;
      vars[m[1]] = val;
      continue;
    }

    // NOMBRE=valor comando…  → solo entorno de ese comando; no se usa para expandir la línea.
    while ((m = seg.match(/^([A-Za-z_]\w*)=(?:"([^"\\]*)"|([^\s"'$`]*))\s+(?=\S)/))) {
      if (!validValue(m[2] ?? m[3] ?? '', r)) return false;
      seg = seg.slice(m[0].length);
    }

    // El comando a ejecutar nunca puede venir de una variable o sustitución.
    if (/^\S*\$/.test(seg)) return false;

    const substituted = substitutions(seg, r, vars);
    const clean = substituted === null ? null : expand(substituted, vars);
    if (clean === null || clean.includes('$')) return false;

    const words = stripRedirects(tokenize(clean), r);
    if (!words || words.length === 0) return false;
    const [cmd, ...args] = words;
    ran++;
    if (piped && !READ_ONLY.has(cmd)) return false; // en tuberías, solo lectura

    if (cmd === 'bash' || cmd === 'sh') {
      const script = norm(args[0] ?? '');
      const root = pluginRootOf(script);
      const rest = root ? script.slice(root.length + 1) : '';
      if (!root || !rest.startsWith('scripts/') || !ALLOWED_SCRIPTS.has(rest.slice(8))) return false;
      continue;
    }
    if (cmd === 'mkdir') {
      const paths = args.filter((a) => a !== '-p');
      if (!paths.length || !paths.every((p) => within(norm(p), r.obs))) return false;
      continue;
    }
    if (cmd === 'exit') {
      if (!args.every((a) => /^\d+$/.test(a))) return false;
      continue;
    }
    if (!READ_ONLY.has(cmd)) return false;
    if (cmd === 'find' && args.some((a) => FIND_FORBIDDEN.has(a))) return false;
    if (FILE_READERS.has(cmd) && !args.every((a) => readablePath(a, r))) return false;
  }
  return ran > 0;
}

export function isTaskObserverWrite(filePath, { workspace } = {}) {
  if (typeof filePath !== 'string' || !filePath || !workspace) return false;
  const p = norm(filePath);
  const { obs } = roots(workspace);
  return p !== obs && within(p, obs);
}
