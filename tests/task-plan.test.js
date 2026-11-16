import { describe, it, expect, vi } from 'vitest';
import { splitSteps, buildPlan, hasMultiStepMarkers } from '../src/core/task-plan.js';
import { routeRequest, classifyByRules } from '../src/core/task-router.js';
import { DEFAULT_APPS } from '../src/core/capabilities.js';
import { buildRoots } from '../src/core/actions.js';

// Etapas 3 y 4 (2026-11-15): pronombres con el último objeto y pedidos de varios pasos.
const PLACES = {
  escritorio: 'C:\\Users\\u\\OneDrive\\Escritorio', documentos: 'C:\\Users\\u\\OneDrive\\Documentos',
  descargas: 'C:\\Users\\u\\Downloads', musica: 'C:\\Users\\u\\Music', imagenes: 'C:\\Users\\u\\OneDrive\\Imágenes', videos: 'C:\\Users\\u\\Videos',
};
const base = { home: 'C:\\Users\\u', places: PLACES, roots: buildRoots(PLACES, ['P:\\']), apps: DEFAULT_APPS };
const noModel = vi.fn(async () => { throw new Error('sin modelo'); });
const route = (text, ctx = base, opts = {}) => routeRequest(text, { mode: 'auto', ctx, classify: noModel, ...opts });

describe('pronombres con el último objeto (etapa 3)', () => {
  const last = `${PLACES.escritorio}\\Facturas`;
  const ctx = { ...base, last };

  it('TP-01 abrila / abrilo / abrí eso → abrir_ruta del último objeto', () => {
    for (const t of ['abrila', 'abrilo', 'abrí eso', 'Ares, abrila por favor']) {
      expect(classifyByRules(t, ctx), t).toEqual({ intent: 'abrir_ruta', params: { ruta: last } });
    }
  });

  it('TP-02 movelo / copialo / borrala con el último objeto', () => {
    expect(classifyByRules('movelo a documentos', ctx)).toEqual({ intent: 'mover', params: { origen: last, destino: PLACES.documentos } });
    expect(classifyByRules('copiala a P:\\Respaldo', ctx)).toEqual({ intent: 'copiar', params: { origen: last, destino: 'P:\\Respaldo' } });
    expect(classifyByRules('borrala', ctx)).toEqual({ intent: 'borrar', params: { ruta: last } });
  });

  it('TP-03 sin último objeto → aclaración «¿Qué cosa?»', async () => {
    expect(await route('abrila')).toMatchObject({ kind: 'clarify', question: expect.stringMatching(/qué cosa/i) });
    expect(await route('movelo a documentos')).toMatchObject({ kind: 'clarify' });
  });
});

describe('splitSteps', () => {
  it('TP-04 corta por "y", "y después", "y luego", ";" y ", después"', () => {
    expect(splitSteps('abrí youtube y poneme música de Queen')).toEqual(['abrí youtube', 'poneme música de Queen']);
    expect(splitSteps('creá una carpeta A en el escritorio, después abrila')).toEqual(['creá una carpeta A en el escritorio', 'abrila']);
    expect(splitSteps('abrí la calculadora; abrí paint y luego cerrá el chrome')).toEqual(['abrí la calculadora', 'abrí paint', 'cerrá el chrome']);
    expect(splitSteps('hola')).toEqual(['hola']);
  });

  it('TP-05 marcadores de varios pasos', () => {
    expect(hasMultiStepMarkers('abrí youtube y poneme música')).toBe(true);
    expect(hasMultiStepMarkers('creá X, después mové Y')).toBe(true);
    expect(hasMultiStepMarkers('recetas de pizza')).toBe(false);
  });
});

describe('buildPlan / routeRequest con planes (etapa 4)', () => {
  it('TP-06 dos acciones por reglas → plan', async () => {
    const d = await route('abrí youtube y poneme música de Queen');
    expect(d).toEqual({ kind: 'plan', steps: [
      { action: 'abrir_web', params: { url: 'https://youtube.com/' } },
      { action: 'musica', params: { consulta: 'Queen' } },
    ] });
  });

  it('TP-07 «ahí» toma la carpeta que dejó el paso anterior', async () => {
    const d = await route('creá una carpeta Facturas en el escritorio y mové informe.pdf de descargas ahí');
    expect(d).toEqual({ kind: 'plan', steps: [
      { action: 'crear_carpeta', params: { ruta: `${PLACES.escritorio}\\Facturas` } },
      { action: 'mover', params: { origen: `${PLACES.descargas}\\informe.pdf`, destino: `${PLACES.escritorio}\\Facturas` } },
    ] });
  });

  it('TP-08 «abrila» después de crear: el pronombre toma el paso anterior', async () => {
    const d = await route('creá una carpeta Viaje en documentos y después abrila');
    expect(d.steps[1]).toEqual({ action: 'abrir_ruta', params: { ruta: `${PLACES.documentos}\\Viaje` } });
  });

  it('TP-09 la frase entera por reglas gana: «recetas de pizza y empanadas» es un solo paso', async () => {
    expect(await route('buscá en google recetas de pizza y empanadas')).toMatchObject({ kind: 'action', action: 'buscar_web', params: { consulta: 'recetas de pizza y empanadas' } });
    expect(await route('poneme música de Charly y Spinetta')).toMatchObject({ kind: 'action', action: 'musica' });
  });

  it('TP-09b frase nueva real 2026-11-16: si cada parte es una acción completa, gana el plan sobre la búsqueda entera', async () => {
    const d = await route('buscá en google el horario del banco y abrí la calculadora');
    expect(d).toMatchObject({ kind: 'plan', steps: [{ action: 'buscar_web', params: { consulta: 'el horario del banco' } }, { action: 'abrir_app' }] });
  });

  it('TP-10 SEGURIDAD: un paso inválido escondido anula todo el plan', async () => {
    const d = await route('creá una carpeta A en el escritorio y borrá todo');
    expect(d.kind).toBe('invalid');
    expect(d.reason).toMatch(/paso 2/i);
  });

  it('TP-11 mixto (un paso necesita a Claude) → Claude coordina', async () => {
    expect((await route('investigá precios de notebooks y creá una carpeta Compras en el escritorio')).kind).toBe('claude');
    expect((await route('abrí youtube y explicame qué es un JOIN')).kind).toBe('claude');
  });

  it('TP-12 más de 5 pasos → Claude; negación en un paso → no hay plan', async () => {
    expect((await route('abrí paint y abrí paint y abrí paint y abrí paint y abrí paint y abrí paint')).kind).toBe('claude');
    expect((await route('creá una carpeta A en el escritorio y no borres nada')).kind).not.toBe('plan');
  });

  it('TP-13 un paso con dato faltante → aclarar ese paso, sin ejecutar nada', async () => {
    const d = await route('abrí youtube y creá una carpeta Fotos');
    expect(d.kind).toBe('clarify');
  });

  it('TP-14 modo Claude no arma planes; modo Local arma planes locales', async () => {
    expect((await route('abrí youtube y poneme música de Queen', base, { mode: 'claude' })).kind).toBe('claude');
    expect((await route('abrí youtube y poneme música de Queen', base, { mode: 'local' })).kind).toBe('plan');
  });

  it('TP-15 buildPlan directo: valida y encadena', () => {
    const plan = buildPlan(['creá una carpeta X en descargas', 'copiá a.txt de documentos ahí'], base);
    expect(plan).toMatchObject({ kind: 'plan' });
    expect(plan.steps[1].params.destino).toBe(`${PLACES.descargas}\\X`);
  });
});
