import { describe, it, expect, vi } from 'vitest';
import { listenDevices, sameDevices, createSegmentMerger } from '../src/core/mic-devices.js';

// Pedido del Señor (2026-11-16): «que tome cualquier dispositivo de entrada». Ares escucha todos los
// micrófonos a la vez; una misma frase captada por dos micrófonos se atiende una sola vez.

const dev = (deviceId, label, kind = 'audioinput', groupId = deviceId) => ({ deviceId, label, kind, groupId });
// Lista real de este equipo (humo 2026-11-16), con los alias de Windows.
const REAL = [
  dev('default', 'Default - Micrófono (3- HoverCam Solo Spark Audio) (0bda:0005)', 'audioinput', 'g-hover'),
  dev('communications', 'Communications - AirPods (Bluetooth)', 'audioinput', 'g-air'),
  dev('a1', 'AirPods (Bluetooth)', 'audioinput', 'g-air'),
  dev('h1', 'Micrófono (3- HoverCam Solo Spark Audio) (0bda:0005)', 'audioinput', 'g-hover'),
  dev('o1', 'Altavoces', 'audiooutput'),
];

describe('mic-devices: qué micrófonos escuchar', () => {
  it('MD-01 todos los micrófonos reales, sin los alias «default» y «communications» ni salidas', () => {
    expect(listenDevices(REAL)).toEqual([
      { deviceId: 'a1', label: 'AirPods (Bluetooth)' },
      { deviceId: 'h1', label: 'Micrófono (3- HoverCam Solo Spark Audio) (0bda:0005)' },
    ]);
  });

  it('MD-02 sin ids reales (permiso aún no dado) usa el predeterminado; sin entradas, ninguno', () => {
    expect(listenDevices([dev('', '', 'audioinput')])).toEqual([{ deviceId: 'default', label: '' }]);
    expect(listenDevices([dev('default', 'Default - Mic')])).toEqual([{ deviceId: 'default', label: 'Default - Mic' }]);
    expect(listenDevices([dev('o1', 'Altavoces', 'audiooutput')])).toEqual([]);
    expect(listenDevices(null)).toEqual([]);
  });

  it('MD-03 sameDevices compara conjuntos de ids, sin importar el orden', () => {
    expect(sameDevices(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameDevices(['a'], ['a', 'b'])).toBe(false);
    expect(sameDevices([], [])).toBe(true);
  });
});

describe('mic-devices: una frase, una sola vez', () => {
  function setup(windowMs = 500) {
    const timers = [];
    const out = [];
    const merger = createSegmentMerger({
      windowMs, onSegment: (seg, info) => out.push({ seg, info }),
      setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    });
    const fire = () => { const t = timers.shift(); t?.fn(); };
    return { merger, out, timers, fire };
  }
  const seg = (v, n = 1600) => new Float32Array(n).fill(v);

  it('MD-04 la misma frase de dos micrófonos: se atiende una vez, la más fuerte', () => {
    const { merger, out, fire } = setup();
    merger.push(seg(0.05), 'h1');
    merger.push(seg(0.2), 'a1');
    expect(out).toHaveLength(0);
    fire();
    expect(out).toHaveLength(1);
    expect(out[0].info.device).toBe('a1');
    expect(out[0].seg[0]).toBeCloseTo(0.2);
  });

  it('MD-05 un solo micrófono: se entrega al cerrar la ventana', () => {
    const { merger, out, fire, timers } = setup(500);
    merger.push(seg(0.1), 'h1');
    expect(timers[0].ms).toBe(500);
    fire();
    expect(out.map((o) => o.info.device)).toEqual(['h1']);
  });

  it('MD-06 dos frases seguidas del MISMO micrófono no se funden: son dos pedidos', () => {
    const { merger, out, fire } = setup();
    merger.push(seg(0.1), 'h1');
    merger.push(seg(0.3), 'h1');
    fire();
    fire();
    expect(out).toHaveLength(2);
  });

  it('MD-07 tras entregar, la ventana se reinicia', () => {
    const { merger, out, fire } = setup();
    merger.push(seg(0.1), 'h1');
    fire();
    merger.push(seg(0.1), 'a1');
    fire();
    expect(out.map((o) => o.info.device)).toEqual(['h1', 'a1']);
  });

  it('MD-08 reset descarta lo pendiente (al dejar de escuchar)', () => {
    const { merger, out, fire } = setup();
    merger.push(seg(0.1), 'h1');
    merger.reset();
    fire();
    expect(out).toHaveLength(0);
  });

  it('MD-09 entrada inválida no rompe ni se entrega', () => {
    const { merger, out, fire } = setup();
    merger.push(null, 'h1');
    merger.push(new Float32Array(0), 'h1');
    fire();
    expect(out).toHaveLength(0);
    expect(vi.isMockFunction(merger.push)).toBe(false);
  });
});
