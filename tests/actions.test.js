import { describe, it, expect } from 'vitest';
import { CAPABILITIES, capabilityLevel } from '../src/core/capabilities.js';
import {
  validateAction, describeAction, isInsideRoots, normalizeWebUrl, googleSearchUrl, youtubeSearchUrl,
  youtubeWatchUrl, resolveClosable, resolvePlace, buildRoots,
} from '../src/core/actions.js';

// Etapa 1 de la evolución (2026-11-15). Decisiones del Señor: permisos escalonados; carpetas
// permitidas = las del usuario + P:\; borrar va a la papelera.
const HOME = 'C:\\Users\\u';
const PLACES = {
  escritorio: 'C:\\Users\\u\\OneDrive\\Escritorio',
  documentos: 'C:\\Users\\u\\OneDrive\\Documentos',
  descargas: 'C:\\Users\\u\\Downloads',
  musica: 'C:\\Users\\u\\Music',
  imagenes: 'C:\\Users\\u\\OneDrive\\Imágenes',
  videos: 'C:\\Users\\u\\Videos',
};
const roots = buildRoots(PLACES, ['P:\\']);
const apps = { calculadora: { type: 'exe', target: 'calc.exe', label: 'Calculadora' }, navegador: { type: 'uri', target: 'https://www.google.com' } };
const ctx = { home: HOME, roots, places: PLACES, apps };
const v = (name, params) => validateAction(name, params, ctx);

describe('catálogo: niveles de permiso', () => {
  it('AC-01 cada acción tiene nivel; los niveles siguen la decisión del Señor', () => {
    for (const c of CAPABILITIES) expect(['free', 'confirm', 'click'], c.name).toContain(c.level);
    const lv = Object.fromEntries(CAPABILITIES.map((c) => [c.name, c.level]));
    for (const n of ['listar_apps', 'listar_scripts', 'info_sistema', 'abrir_app', 'abrir_ruta', 'abrir_web', 'buscar_web', 'musica', 'buscar_archivo']) expect(lv[n], n).toBe('free');
    for (const n of ['crear_carpeta', 'copiar', 'mover']) expect(lv[n], n).toBe('confirm');
    for (const n of ['borrar', 'cerrar_app', 'ejecutar_script']) expect(lv[n], n).toBe('click');
  });

  it('AC-02 capabilityLevel acepta el nombre MCP y el corto; lo desconocido es null', () => {
    expect(capabilityLevel('mcp__ares__borrar')).toBe('click');
    expect(capabilityLevel('copiar')).toBe('confirm');
    expect(capabilityLevel('mcp__ares__formatear')).toBeNull();
    expect(capabilityLevel('mcp__otro__borrar')).toBeNull();
    expect(capabilityLevel(undefined)).toBeNull();
  });
});

describe('carpetas permitidas', () => {
  it('AC-03 dentro, la raíz misma y fuera', () => {
    expect(isInsideRoots('C:\\Users\\u\\Downloads\\a.pdf', roots)).toBe('inside');
    expect(isInsideRoots('c:\\users\\U\\downloads', roots)).toBe('root');
    expect(isInsideRoots('P:\\Desarrollos\\x', roots)).toBe('inside');
    expect(isInsideRoots('C:\\Users\\u\\AppData\\x', roots)).toBeNull();
    expect(isInsideRoots('D:\\x', roots)).toBeNull();
    expect(isInsideRoots('C:\\Users\\u\\Downloads2\\x', roots)).toBeNull(); // prefijo no es carpeta
  });

  it('AC-04 ATAQUE: .. , puntos o espacios finales y rutas de red no escapan', () => {
    expect(isInsideRoots('C:\\Users\\u\\Downloads\\..\\AppData\\x', roots)).toBeNull();
    expect(isInsideRoots('C:\\Users\\u\\Downloads.\\..\\..\\..\\Windows', roots)).toBeNull();
    expect(isInsideRoots('\\\\servidor\\Downloads', roots)).toBeNull();
    expect(isInsideRoots('Downloads\\x', roots)).toBeNull();
    expect(isInsideRoots(42, roots)).toBeNull();
  });

  it('AC-05 resolvePlace: nombres comunes de carpetas y rutas absolutas', () => {
    expect(resolvePlace('el escritorio', PLACES)).toBe(PLACES.escritorio);
    expect(resolvePlace('Mis Documentos', PLACES)).toBe(PLACES.documentos);
    expect(resolvePlace('descargas', PLACES)).toBe(PLACES.descargas);
    expect(resolvePlace('música', PLACES)).toBe(PLACES.musica);
    expect(resolvePlace('imagenes', PLACES)).toBe(PLACES.imagenes);
    expect(resolvePlace('P:\\Proyectos', PLACES)).toBe('P:\\Proyectos');
    expect(resolvePlace('documentos\\facturas', PLACES)).toBe(`${PLACES.documentos}\\facturas`);
    expect(resolvePlace('la heladera', PLACES)).toBeNull();
  });
});

describe('validación por acción', () => {
  it('AC-06 crear_carpeta: dentro de las permitidas y nunca una raíz', () => {
    expect(v('crear_carpeta', { ruta: `${PLACES.escritorio}\\Facturas` })).toEqual({ ok: true, params: { ruta: `${PLACES.escritorio}\\Facturas` } });
    expect(v('crear_carpeta', { ruta: PLACES.escritorio }).ok).toBe(false);
    expect(v('crear_carpeta', { ruta: 'C:\\Windows\\x' }).ok).toBe(false);
    expect(v('crear_carpeta', {})).toMatchObject({ ok: false, missing: 'ruta' });
    expect(v('crear_carpeta', { ruta: `${PLACES.escritorio}\\a<b` }).ok).toBe(false); // caracteres inválidos en Windows
  });

  it('AC-07 copiar/mover: origen dentro (no raíz), destino dentro o raíz; comillas se quitan', () => {
    const ok = v('copiar', { origen: `"${PLACES.descargas}\\informe.pdf"`, destino: PLACES.documentos });
    expect(ok).toEqual({ ok: true, params: { origen: `${PLACES.descargas}\\informe.pdf`, destino: PLACES.documentos } });
    expect(v('mover', { origen: PLACES.descargas, destino: 'P:\\x' }).ok).toBe(false);
    expect(v('mover', { origen: `${PLACES.descargas}\\a`, destino: 'C:\\Program Files\\a' }).ok).toBe(false);
    expect(v('copiar', { origen: `${PLACES.descargas}\\a` })).toMatchObject({ ok: false, missing: 'destino' });
    expect(v('copiar', { origen: `${PLACES.descargas}\\a`, destino: `${PLACES.descargas}\\a\\sub` }).ok).toBe(false); // dentro de sí mismo
  });

  it('AC-08 ATAQUE: borrar nunca toca una raíz, rutas sensibles ni fuera de las permitidas', () => {
    expect(v('borrar', { ruta: `${PLACES.descargas}\\viejo.zip` }).ok).toBe(true);
    for (const ruta of [PLACES.descargas, 'P:\\', 'C:\\', '*', 'todo', `${PLACES.descargas}\\*`, `${HOME}\\.ssh\\id_rsa`, 'P:\\Desarrollos\\x\\.env', 'C:\\Users\\u\\Downloads\\..\\..\\..']) {
      expect(v('borrar', { ruta }).ok, ruta).toBe(false);
    }
  });

  it('AC-09 abrir_web: solo http/https; dominio suelto se completa', () => {
    expect(v('abrir_web', { url: 'youtube.com' })).toEqual({ ok: true, params: { url: 'https://youtube.com/' } });
    expect(v('abrir_web', { url: 'https://www.mercadolibre.com.ar/ofertas' }).params.url).toBe('https://www.mercadolibre.com.ar/ofertas');
    for (const url of ['file:///C:/Windows/system32/calc.exe', 'javascript:alert(1)', 'ms-settings:', 'https://user:pass@x.com', 'no es una url', '']) {
      expect(v('abrir_web', { url }).ok, url).toBe(false);
    }
  });

  it('AC-10 buscar_web y musica: consulta de 1 a 200 caracteres, codificada en la URL', () => {
    expect(v('buscar_web', { consulta: '  clima Córdoba  ' })).toEqual({ ok: true, params: { consulta: 'clima Córdoba' } });
    expect(v('musica', { consulta: '' })).toMatchObject({ ok: false, missing: 'consulta' });
    expect(v('musica', { consulta: 'x'.repeat(201) }).ok).toBe(false);
    expect(googleSearchUrl('a & b "c"')).toBe('https://www.google.com/search?q=a%20%26%20b%20%22c%22');
    expect(youtubeSearchUrl('Let It Be')).toBe('https://www.youtube.com/results?search_query=Let%20It%20Be');
  });

  it('AC-11 youtubeWatchUrl: solo ids de 11 caracteres válidos', () => {
    expect(youtubeWatchUrl('CGj85pVzRJs')).toBe('https://www.youtube.com/watch?v=CGj85pVzRJs');
    for (const id of ['', 'abc', 'CGj85pVzRJs&list=x', '../../evil1', null]) expect(youtubeWatchUrl(id), String(id)).toBeNull();
  });

  it('AC-12 cerrar_app: apps conocidas o exe del catálogo; nunca Ares, el Explorador ni el sistema', () => {
    expect(resolveClosable('chrome', apps)).toBe('chrome.exe');
    expect(resolveClosable('el Chrome', apps)).toBe('chrome.exe');
    expect(resolveClosable('Google Chrome', apps)).toBe('chrome.exe');
    expect(resolveClosable('calculadora', apps)).toBe('CalculatorApp.exe');
    expect(resolveClosable('mi app', { 'mi app': { type: 'exe', target: 'D:\\Apps\\MiApp.exe' } })).toBe('MiApp.exe');
    for (const n of ['explorador', 'explorer', 'ares', 'electron', 'svchost', 'winlogon', 'navegador', '', 'chrome.exe & calc']) {
      expect(resolveClosable(n, apps), n).toBeNull();
    }
    expect(v('cerrar_app', { nombre: 'Chrome' })).toEqual({ ok: true, params: { nombre: 'Chrome', imagen: 'chrome.exe' } });
    expect(v('cerrar_app', { nombre: 'svchost' }).ok).toBe(false);
  });

  it('AC-13 buscar_archivo: nombre simple; carpeta opcional dentro de las permitidas', () => {
    expect(v('buscar_archivo', { nombre: 'informe' })).toEqual({ ok: true, params: { nombre: 'informe' } });
    expect(v('buscar_archivo', { nombre: 'informe', carpeta: 'descargas' }).params.carpeta).toBe(PLACES.descargas);
    expect(v('buscar_archivo', { nombre: '..\\..\\x' }).ok).toBe(false);
    expect(v('buscar_archivo', { nombre: 'a', carpeta: 'C:\\Windows' }).ok).toBe(false);
  });

  it('AC-14 acciones existentes: abrir_app valida contra el catálogo', () => {
    expect(v('abrir_app', { nombre: 'Calculadora' }).ok).toBe(true);
    expect(v('abrir_app', { nombre: 'regedit' }).ok).toBe(false);
    expect(v('acción_inventada', {}).ok).toBe(false);
  });

  it('AC-15 parámetros no string o de más se rechazan o se ignoran sin lanzar', () => {
    expect(v('crear_carpeta', { ruta: { toString: () => 'C:\\x' } }).ok).toBe(false);
    expect(v('buscar_web', { consulta: 'x', extra: 'y' }).params).toEqual({ consulta: 'x' });
    expect(() => v('copiar', null)).not.toThrow();
  });
});

describe('describeAction (burbuja de aprobación)', () => {
  it('AC-16 título y detalle legibles', () => {
    expect(describeAction('mover', { origen: 'C:\\a\\x.pdf', destino: 'P:\\y' })).toEqual({ title: 'Mover', detail: 'C:\\a\\x.pdf\n→ P:\\y' });
    expect(describeAction('borrar', { ruta: 'C:\\a\\x' })).toEqual({ title: 'Mandar a la papelera', detail: 'C:\\a\\x' });
    expect(describeAction('cerrar_app', { nombre: 'Chrome', imagen: 'chrome.exe' }).title).toBe('Cerrar programa');
  });
});
