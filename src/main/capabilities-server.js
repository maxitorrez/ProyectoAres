// Capacidades de Ares como herramientas MCP dentro del proceso (etapa 2).
// Cada acción valida con src/core/capabilities.js, se ejecuta sin shell y
// queda registrada. La aprobación la decide canUseTool (permission-policy).

import { CAPABILITIES, resolveApp, blockedReason, resolveScript, isAppxId } from '../core/capabilities.js';

const MAX_OUTPUT = 4000;
const ok = (text) => ({ content: [{ type: 'text', text }] });
const fail = (text) => ({ content: [{ type: 'text', text }], isError: true });
const clip = (s) => (s.length > MAX_OUTPUT ? `${s.slice(0, MAX_OUTPUT - 1)}…` : s);

export function createCapabilityHandlers({
  apps, home, scriptsDir, listScripts, openPath, openExternal, spawnFn, realpath,
  systemInfo, log = () => {}, now = () => new Date().toISOString(), scriptTimeoutMs = 60_000,
}) {
  const kindOf = Object.fromEntries(CAPABILITIES.map((c) => [c.name, c.kind]));
  const getApps = typeof apps === 'function' ? apps : () => apps; // la config puede cambiar

  // Envuelve cada acción: registra el resultado y convierte excepciones en error.
  const wrap = (name, fn) => async (args = {}) => {
    const record = (outcome, detail) => log({ ts: now(), tool: name, kind: kindOf[name], input: args, outcome, detail });
    try {
      const r = await fn(args ?? {});
      record(r.blocked ? 'blocked' : r.isError ? 'error' : 'ok', r.content?.[0]?.text);
      const { blocked, ...result } = r;
      return result;
    } catch (err) {
      const msg = err?.message ?? String(err);
      record('error', msg);
      return fail(`No se pudo: ${msg}`);
    }
  };
  const blocked = (text) => ({ ...fail(text), blocked: true });

  const handlers = {
    listar_apps: async () => ok(Object.entries(getApps()).map(([k, a]) => `- ${k}${a.label && a.label.toLowerCase() !== k ? ` (${a.label})` : ''}`).join('\n') || 'No hay aplicaciones configuradas.'),

    listar_scripts: async () => {
      const list = listScripts();
      return ok(list.length ? `Carpeta: ${scriptsDir}\n${list.map((s) => `- ${s}`).join('\n')}` : `No hay scripts en ${scriptsDir}.`);
    },

    info_sistema: async () => ok(JSON.stringify(systemInfo(), null, 2)),

    abrir_app: async ({ nombre }) => {
      const app = resolveApp(nombre, getApps());
      if (!app) return blocked(`"${String(nombre ?? '').slice(0, 60)}" no está en la lista de aplicaciones permitidas. Use listar_apps.`);
      if (app.type === 'uri') await openExternal(app.target);
      else if (app.type === 'appx') {
        if (!isAppxId(app.target)) return blocked(`"${app.label ?? nombre}" tiene un identificador de app inválido.`);
        spawnFn('explorer.exe', [`shell:AppsFolder\\${app.target}`], { detached: true, shell: false, stdio: 'ignore', windowsHide: false }).unref?.();
      }
      else spawnFn(app.target, [], { detached: true, shell: false, stdio: 'ignore', windowsHide: false }).unref?.();
      return ok(`Abrí ${app.label ?? nombre}.`);
    },

    abrir_ruta: async ({ ruta }) => {
      const ctx = { home };
      const why = blockedReason(ruta, ctx);
      if (why) return blocked(why);
      let real;
      try { real = realpath(ruta.trim()); } catch (err) {
        if (err?.code === 'ENOENT') return fail(`La ruta ${ruta} no existe.`);
        throw err;
      }
      const why2 = blockedReason(real, ctx); // un enlace o acceso puede apuntar a otro lado
      if (why2) return blocked(why2);
      const err = await openPath(real);
      return err ? fail(`Windows no pudo abrirla: ${err}`) : ok(`Abrí ${real}.`);
    },

    ejecutar_script: async ({ nombre, argumentos }) => {
      let cmd;
      try { cmd = resolveScript(nombre, argumentos ?? [], { dir: scriptsDir, listing: listScripts() }); } catch (err) {
        return blocked(err.message);
      }
      return new Promise((resolve) => {
        const child = spawnFn(cmd.command, cmd.args, { shell: false, cwd: scriptsDir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        let done = false;
        const add = (b) => { if (out.length < MAX_OUTPUT * 2) out += b.toString(); };
        child.stdout?.on('data', add);
        child.stderr?.on('data', add);
        const timer = setTimeout(() => {
          if (done) return;
          done = true;
          child.kill();
          resolve(fail(`El script ${nombre} superó el tiempo máximo (${Math.round(scriptTimeoutMs / 1000)} s) y se detuvo.\n${clip(out)}`));
        }, scriptTimeoutMs);
        const finish = (r) => { if (done) return; done = true; clearTimeout(timer); resolve(r); };
        child.on('error', (err) => finish(fail(`No se pudo iniciar: ${err.message}`)));
        child.on('close', (code) => {
          const body = `${nombre} terminó con código ${code}.\n${clip(out.trim())}`;
          finish(code === 0 ? ok(body) : fail(body));
        });
      });
    },
  };

  return Object.fromEntries(Object.entries(handlers).map(([n, fn]) => [n, wrap(n, fn)]));
}

/** Arma el servidor MCP `ares` con el SDK (inyectado para poder probarlo). */
export function createAresMcpServer({ handlers, sdk, z }) {
  const shapes = {
    listar_apps: {},
    listar_scripts: {},
    info_sistema: {},
    abrir_app: z ? { nombre: z.string().describe('Nombre de la app, tal como lo da listar_apps') } : {},
    abrir_ruta: z ? { ruta: z.string().describe('Ruta absoluta de la carpeta o documento') } : {},
    ejecutar_script: z ? {
      nombre: z.string().describe('Nombre del archivo, tal como lo da listar_scripts'),
      argumentos: z.array(z.string()).max(5).optional().describe('Argumentos simples (sin & | < > % " ^ ! ; $ `)'),
    } : {},
    // Acciones nuevas (2026-11-15): validan y confinan en action-runner.
    abrir_web: z ? { url: z.string().describe('Dirección http/https o dominio (ej. youtube.com)') } : {},
    buscar_web: z ? { consulta: z.string().describe('Qué buscar en Google') } : {},
    musica: z ? { consulta: z.string().describe('Canción, artista o género') } : {},
    buscar_archivo: z ? {
      nombre: z.string().describe('Parte del nombre del archivo o carpeta, sin rutas'),
      carpeta: z.string().optional().describe('Dónde buscar: escritorio, documentos, descargas… o una ruta absoluta'),
    } : {},
    crear_carpeta: z ? { ruta: z.string().describe('Ruta absoluta de la carpeta nueva') } : {},
    copiar: z ? { origen: z.string().describe('Ruta absoluta del archivo o carpeta'), destino: z.string().describe('Carpeta destino (absoluta)') } : {},
    mover: z ? { origen: z.string().describe('Ruta absoluta del archivo o carpeta'), destino: z.string().describe('Carpeta destino (absoluta)') } : {},
    borrar: z ? { ruta: z.string().describe('Ruta absoluta; va a la papelera') } : {},
    cerrar_app: z ? { nombre: z.string().describe('Programa a cerrar (chrome, word, spotify…)') } : {},
  };
  const tools = CAPABILITIES.map((c) => sdk.tool(c.name, c.description, shapes[c.name] ?? {}, (args) => handlers[c.name](args), {
    annotations: {
      readOnlyHint: c.kind === 'query',
      destructiveHint: c.level === 'click',
      openWorldHint: false,
    },
  }));
  return sdk.createSdkMcpServer({
    name: 'ares',
    version: '1.0.0',
    instructions: 'Capacidades locales de Ares en el equipo del Señor: abrir apps, carpetas, documentos y sitios; buscar en Google y poner música; buscar, crear, copiar, mover y mandar a la papelera archivos dentro de sus carpetas; cerrar programas; ejecutar scripts. Abrir y buscar son libres; crear, copiar y mover piden «Confirmo»; borrar, cerrar y scripts piden clic.',
    tools,
  });
}
