import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalActions } from '../src/main/local-actions.js';

// Ejecutores de las acciones nuevas: archivos sobre una carpeta real; red, papelera y procesos simulados.
const dirs = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function setup(over = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ares-actions-'));
  dirs.push(root);
  const opened = [];
  const execCalls = [];
  const deps = {
    openExternal: vi.fn(async (u) => { opened.push(u); }),
    trashItem: vi.fn(async (p) => rmSync(p, { recursive: true, force: true })),
    execFile: vi.fn(async (cmd, args) => { execCalls.push([cmd, ...args]); return { stdout: '', code: 0 }; }),
    ytDlp: 'C:\\yt\\yt-dlp.exe',
    roots: [root],
    home: 'C:\\Users\\u',
    sleep: async () => {},
    ...over,
  };
  return { root, opened, execCalls, deps, a: createLocalActions(deps) };
}

describe('acciones web', () => {
  it('LA-01 abrir_web y buscar_web abren la URL armada', async () => {
    const { a, opened } = setup();
    expect(await a.abrir_web({ url: 'https://youtube.com/' })).toMatchObject({ ok: true, verified: true });
    expect(await a.buscar_web({ consulta: 'clima Córdoba' })).toMatchObject({ ok: true, verified: true });
    expect(opened).toEqual(['https://youtube.com/', 'https://www.google.com/search?q=clima%20C%C3%B3rdoba']);
  });

  it('LA-02 musica: yt-dlp devuelve el id → abre el video; sin shell y con "--" antes de la búsqueda', async () => {
    const execFile = vi.fn(async () => ({ stdout: 'CGj85pVzRJs\n', code: 0 }));
    const { a, opened } = setup({ execFile });
    const r = await a.musica({ consulta: '-x Beatles' });
    expect(r).toMatchObject({ ok: true, verified: true });
    expect(opened).toEqual(['https://www.youtube.com/watch?v=CGj85pVzRJs']);
    const [cmd, args, opts] = execFile.mock.calls[0];
    expect(cmd).toBe('C:\\yt\\yt-dlp.exe');
    expect(args.slice(-2)).toEqual(['--', 'ytsearch1:-x Beatles']);
    expect(opts).toMatchObject({ timeout: expect.any(Number) });
  });

  it('LA-03 musica: si yt-dlp falla, da un id raro o no está, abre la búsqueda de YouTube y lo dice', async () => {
    for (const over of [
      { execFile: vi.fn(async () => { throw new Error('timeout'); }) },
      { execFile: vi.fn(async () => ({ stdout: 'ERROR: esto no es un id', code: 0 })) },
      { ytDlp: null },
    ]) {
      const { a, opened } = setup(over);
      const r = await a.musica({ consulta: 'Soda Stereo' });
      expect(r.ok).toBe(true);
      expect(r.text).toMatch(/búsqueda/i);
      expect(opened).toEqual(['https://www.youtube.com/results?search_query=Soda%20Stereo']);
    }
  });
});

describe('acciones de archivos (carpeta real)', () => {
  it('LA-04 crear_carpeta crea y verifica; si ya existe no la toca', async () => {
    const { a, root } = setup();
    const p = join(root, 'Facturas');
    expect(await a.crear_carpeta({ ruta: p })).toMatchObject({ ok: true, verified: true });
    expect(existsSync(p)).toBe(true);
    expect(await a.crear_carpeta({ ruta: p })).toMatchObject({ ok: false });
  });

  it('LA-05 copiar a una carpeta: conserva el original, no sobrescribe', async () => {
    const { a, root } = setup();
    mkdirSync(join(root, 'dest'));
    writeFileSync(join(root, 'informe.pdf'), 'A');
    expect(await a.copiar({ origen: join(root, 'informe.pdf'), destino: join(root, 'dest') })).toMatchObject({ ok: true, verified: true });
    expect(readFileSync(join(root, 'dest', 'informe.pdf'), 'utf8')).toBe('A');
    expect(existsSync(join(root, 'informe.pdf'))).toBe(true);
    writeFileSync(join(root, 'informe.pdf'), 'B');
    expect(await a.copiar({ origen: join(root, 'informe.pdf'), destino: join(root, 'dest') })).toMatchObject({ ok: false });
    expect(readFileSync(join(root, 'dest', 'informe.pdf'), 'utf8')).toBe('A'); // no sobrescribió
  });

  it('LA-06 copiar una carpeta entera; origen o destino inexistente = error claro', async () => {
    const { a, root } = setup();
    mkdirSync(join(root, 'src', 'sub'), { recursive: true });
    writeFileSync(join(root, 'src', 'sub', 'x.txt'), 'x');
    mkdirSync(join(root, 'dest'));
    expect((await a.copiar({ origen: join(root, 'src'), destino: join(root, 'dest') })).ok).toBe(true);
    expect(existsSync(join(root, 'dest', 'src', 'sub', 'x.txt'))).toBe(true);
    expect(await a.copiar({ origen: join(root, 'nada'), destino: join(root, 'dest') })).toMatchObject({ ok: false, text: expect.stringMatching(/no existe/i) });
    expect(await a.copiar({ origen: join(root, 'src'), destino: join(root, 'no-hay') })).toMatchObject({ ok: false, text: expect.stringMatching(/destino/i) });
  });

  it('LA-07 mover: el original desaparece y el destino existe', async () => {
    const { a, root } = setup();
    mkdirSync(join(root, 'dest'));
    writeFileSync(join(root, 'a.txt'), 'a');
    expect(await a.mover({ origen: join(root, 'a.txt'), destino: join(root, 'dest') })).toMatchObject({ ok: true, verified: true });
    expect(existsSync(join(root, 'a.txt'))).toBe(false);
    expect(existsSync(join(root, 'dest', 'a.txt'))).toBe(true);
  });

  it('LA-08 mover entre unidades (EXDEV): copia, verifica y recién entonces borra el original', async () => {
    const order = [];
    const { a, root } = setup({ rename: async () => { order.push('rename'); const e = new Error('cross-device'); e.code = 'EXDEV'; throw e; } });
    mkdirSync(join(root, 'dest'));
    writeFileSync(join(root, 'a.txt'), 'a');
    expect(await a.mover({ origen: join(root, 'a.txt'), destino: join(root, 'dest') })).toMatchObject({ ok: true, verified: true });
    expect(order).toEqual(['rename']);
    expect(existsSync(join(root, 'dest', 'a.txt'))).toBe(true);
    expect(existsSync(join(root, 'a.txt'))).toBe(false);
  });

  it('LA-09 borrar va a la papelera y verifica; lo inexistente es error', async () => {
    const { a, root, deps } = setup();
    writeFileSync(join(root, 'viejo.zip'), 'z');
    expect(await a.borrar({ ruta: join(root, 'viejo.zip') })).toMatchObject({ ok: true, verified: true });
    expect(deps.trashItem).toHaveBeenCalledWith(join(root, 'viejo.zip'));
    expect(await a.borrar({ ruta: join(root, 'viejo.zip') })).toMatchObject({ ok: false });
  });

  it('LA-10 si la papelera "funciona" pero el archivo sigue, no se declara hecho', async () => {
    const { a, root } = setup({ trashItem: vi.fn(async () => {}) });
    writeFileSync(join(root, 'x.txt'), 'x');
    expect(await a.borrar({ ruta: join(root, 'x.txt') })).toMatchObject({ ok: false, verified: false });
  });

  it('LA-11 buscar_archivo: encuentra por nombre sin tildes ni mayúsculas, sin entrar en node_modules ni seguir enlaces', async () => {
    const { a, root } = setup();
    mkdirSync(join(root, 'Documentos', 'Facturas'), { recursive: true });
    writeFileSync(join(root, 'Documentos', 'Facturas', 'Informe Año 2026.pdf'), '');
    mkdirSync(join(root, 'node_modules', 'informe'), { recursive: true });
    writeFileSync(join(root, 'node_modules', 'informe', 'informe.js'), '');
    try { symlinkSync(join(root, 'Documentos'), join(root, 'enlace'), 'junction'); } catch { /* sin permiso de enlaces */ }
    const r = await a.buscar_archivo({ nombre: 'informe ano' });
    expect(r.ok).toBe(true);
    expect(r.data).toEqual([join(root, 'Documentos', 'Facturas', 'Informe Año 2026.pdf')]);
  });

  it('LA-12 buscar_archivo: sin resultados lo dice; tope de resultados', async () => {
    const { a, root } = setup();
    for (let i = 0; i < 30; i++) writeFileSync(join(root, `foto${i}.jpg`), '');
    expect((await a.buscar_archivo({ nombre: 'nada-de-esto' })).text).toMatch(/no encontré/i);
    expect((await a.buscar_archivo({ nombre: 'foto' })).data.length).toBe(15);
  });
});

describe('cerrar programas', () => {
  const csv = (img) => `"${img}","1234","Console","1","10.000 KB"\r\n`;

  it('LA-13 cierra sin /F y verifica que el proceso ya no esté', async () => {
    let running = true;
    const execFile = vi.fn(async (cmd, args) => {
      if (cmd === 'tasklist') return { stdout: running ? csv('chrome.exe') : 'INFORMACIÓN: no hay tareas ejecutándose', code: 0 };
      if (cmd === 'taskkill') { running = false; return { stdout: 'CORRECTO', code: 0 }; }
      return { stdout: '', code: 1 };
    });
    const { a } = setup({ execFile });
    expect(await a.cerrar_app({ nombre: 'Chrome', imagen: 'chrome.exe' })).toMatchObject({ ok: true, verified: true });
    const kill = execFile.mock.calls.find(([c]) => c === 'taskkill');
    expect(kill[1]).toEqual(['/IM', 'chrome.exe']);
    expect(kill[1]).not.toContain('/F');
  });

  it('LA-14 si no estaba abierto lo dice; si sigue abierto (pide guardar) no se declara hecho', async () => {
    const notRunning = vi.fn(async () => ({ stdout: 'INFORMACIÓN: no hay tareas', code: 0 }));
    expect((await setup({ execFile: notRunning }).a.cerrar_app({ nombre: 'Word', imagen: 'WINWORD.EXE' })).text).toMatch(/no estaba abierto/i);
    const stubborn = vi.fn(async (cmd) => ({ stdout: cmd === 'tasklist' ? csv('WINWORD.EXE') : 'CORRECTO', code: 0 }));
    expect(await setup({ execFile: stubborn }).a.cerrar_app({ nombre: 'Word', imagen: 'WINWORD.EXE' })).toMatchObject({ ok: false, verified: false });
  });
});
