import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTransitions, PRESETS } from '../src/core/transitions.js';

const el = () => ({ hidden: true, style: { opacity: '', transform: '' } });

// animate falso: registra llamadas y deja resolver cada animación a mano.
function fakeAnimate() {
  const calls = [];
  const animate = (target, keyframes, options) => {
    let done;
    const finished = new Promise((r) => { done = r; });
    const anim = { finished, stopped: false, stop() { this.stopped = true; }, done };
    calls.push({ target, keyframes, options, anim });
    return anim;
  };
  return { animate, calls };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('transiciones del panel, la burbuja y los mensajes (Motion)', () => {
  it('TR-01 show muestra el elemento y lo anima con el preset', () => {
    const { animate, calls } = fakeAnimate();
    const t = createTransitions({ animate, reducedMotion: () => false });
    const p = el();
    t.show(p, 'panelIn');
    expect(p.hidden).toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].keyframes).toEqual(PRESETS.panelIn.keyframes);
    expect(t.isShown(p)).toBe(true);
  });

  it('TR-02 con "reducir movimiento" no anima: muestra y oculta al instante', async () => {
    const { animate, calls } = fakeAnimate();
    const t = createTransitions({ animate, reducedMotion: () => true });
    const p = el();
    t.show(p, 'panelIn');
    expect(p.hidden).toBe(false);
    await t.hide(p, 'panelOut');
    expect(p.hidden).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('TR-03 sin Motion cargado funciona igual, sin animar', async () => {
    const t = createTransitions({ animate: undefined, reducedMotion: () => false });
    const p = el();
    t.show(p, 'panelIn');
    expect(p.hidden).toBe(false);
    await t.hide(p, 'panelOut');
    expect(p.hidden).toBe(true);
  });

  it('TR-04 hide anima la salida y oculta recién al terminar; mientras tanto isShown es false', async () => {
    const { animate, calls } = fakeAnimate();
    const t = createTransitions({ animate, reducedMotion: () => false });
    const p = el();
    t.show(p, 'panelIn');
    const done = t.hide(p, 'panelOut');
    expect(calls[1].keyframes).toEqual(PRESETS.panelOut.keyframes);
    expect(calls[0].anim.stopped).toBe(true); // la entrada se corta
    expect(p.hidden).toBe(false);
    expect(t.isShown(p)).toBe(false);
    calls[1].anim.done();
    await done;
    expect(p.hidden).toBe(true);
    expect(p.style).toEqual({ opacity: '', transform: '' }); // limpia estilos para la próxima vez
  });

  it('TR-05 volver a mostrar durante la salida la cancela: el elemento queda visible', async () => {
    const { animate, calls } = fakeAnimate();
    const t = createTransitions({ animate, reducedMotion: () => false });
    const p = el();
    t.show(p, 'panelIn');
    const done = t.hide(p, 'panelOut');
    t.show(p, 'panelIn');
    expect(calls[1].anim.stopped).toBe(true);
    calls[1].anim.done(); // la salida vieja termina tarde
    await done;
    await tick();
    expect(p.hidden).toBe(false);
    expect(t.isShown(p)).toBe(true);
  });

  it('TR-06 ocultar algo ya oculto no anima', async () => {
    const { animate, calls } = fakeAnimate();
    const t = createTransitions({ animate, reducedMotion: () => false });
    const p = el();
    await t.hide(p, 'panelOut');
    expect(p.hidden).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('TR-07 enter anima la entrada sin tocar hidden (mensajes nuevos)', () => {
    const { animate, calls } = fakeAnimate();
    const t = createTransitions({ animate, reducedMotion: () => false });
    const m = { hidden: false, style: {} };
    t.enter(m, 'msgIn');
    expect(m.hidden).toBe(false);
    expect(calls[0].keyframes).toEqual(PRESETS.msgIn.keyframes);
  });

  it('TR-08 si animate falla, el estado final igual es el correcto', async () => {
    const t = createTransitions({ animate: () => { throw new Error('boom'); }, reducedMotion: () => false });
    const p = el();
    t.show(p, 'panelIn');
    expect(p.hidden).toBe(false);
    await t.hide(p, 'panelOut');
    expect(p.hidden).toBe(true);
    expect(() => t.enter({ hidden: false, style: {} }, 'msgIn')).not.toThrow();
  });

  it('TR-09 las salidas son más rápidas que las entradas y todo dura ≤ 300 ms', () => {
    const dur = (o) => o.visualDuration ?? o.duration;
    expect(dur(PRESETS.panelOut.options)).toBeLessThan(dur(PRESETS.panelIn.options));
    expect(dur(PRESETS.toastOut.options)).toBeLessThan(dur(PRESETS.toastIn.options));
    for (const p of Object.values(PRESETS)) expect(dur(p.options)).toBeLessThanOrEqual(0.3);
  });

  it('TR-10 index.html carga motion.js (UMD) antes que renderer.js y la ruta existe', () => {
    const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../src/renderer');
    const html = readFileSync(resolve(dir, 'index.html'), 'utf8');
    const m = html.match(/<script src="([^"]*motion\.js)"><\/script>/);
    expect(m).not.toBeNull();
    expect(existsSync(resolve(dir, m[1]))).toBe(true);
    expect(html.indexOf(m[0])).toBeLessThan(html.indexOf('src="renderer.js"'));
  });
});
