import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { createWindowRecovery, formatRecoveryEntry } from '../src/main/window-recovery.js';

// Incidente 2026-11-12: el proceso principal siguió vivo sin renderer y Ares quedó mudo.
function fakeWindow() {
  const win = new EventEmitter();
  win.webContents = new EventEmitter();
  win.webContents.reload = vi.fn();
  win.webContents.forcefullyCrashRenderer = vi.fn();
  win.destroyed = false;
  win.isDestroyed = () => win.destroyed;
  return win;
}

function setup(opts = {}) {
  let t = 0;
  const timers = [];
  const log = vi.fn();
  const onGiveUp = vi.fn();
  const onRecovered = vi.fn();
  const rec = createWindowRecovery({
    log,
    onGiveUp,
    onRecovered,
    now: () => t,
    setTimer: (fn, ms) => { const h = { fn, at: t + ms, live: true }; timers.push(h); return h; },
    clearTimer: (h) => { if (h) h.live = false; },
    ...opts,
  });
  const win = fakeWindow();
  rec.attach(win);
  const advance = (ms) => {
    t += ms;
    for (const h of timers) if (h.live && h.at <= t) { h.live = false; h.fn(); }
  };
  const gone = (reason = 'crashed', exitCode = -1) => win.webContents.emit('render-process-gone', {}, { reason, exitCode });
  return { rec, win, log, onGiveUp, onRecovered, advance, gone };
}

describe('window-recovery', () => {
  it('WR-01 si el renderer muere, recarga la ventana y registra el motivo', () => {
    const { win, log, gone } = setup();
    gone('crashed', 3);
    expect(win.webContents.reload).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: 'render-process-gone', reason: 'crashed', exitCode: 3, action: 'reload' }));
  });

  it('WR-02 salida limpia o cierre de la app: no recarga', () => {
    const a = setup();
    a.gone('clean-exit', 0);
    expect(a.win.webContents.reload).not.toHaveBeenCalled();
    let quitting = false;
    const b = setup({ isQuitting: () => quitting });
    quitting = true;
    b.gone('killed');
    expect(b.win.webContents.reload).not.toHaveBeenCalled();
  });

  it('WR-03 más de 3 caídas en un minuto: se rinde una sola vez y no recarga en bucle', () => {
    const { win, log, onGiveUp, gone, advance } = setup();
    for (let i = 0; i < 3; i++) { gone(); advance(1000); }
    expect(win.webContents.reload).toHaveBeenCalledTimes(3);
    gone();
    gone();
    expect(win.webContents.reload).toHaveBeenCalledTimes(3);
    expect(onGiveUp).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ action: 'give-up' }));
  });

  it('WR-04 las caídas de hace más de un minuto no cuentan', () => {
    const { win, onGiveUp, gone, advance } = setup();
    for (let i = 0; i < 3; i++) gone();
    advance(61_000);
    gone();
    expect(win.webContents.reload).toHaveBeenCalledTimes(4);
    expect(onGiveUp).not.toHaveBeenCalled();
  });

  it('WR-05 ventana colgada 10 s: mata el renderer, recarga una sola vez y lo registra', () => {
    const { win, log, advance, gone } = setup();
    win.emit('unresponsive');
    advance(9_999);
    expect(win.webContents.forcefullyCrashRenderer).not.toHaveBeenCalled();
    advance(1);
    expect(win.webContents.forcefullyCrashRenderer).toHaveBeenCalledTimes(1);
    // Humo real 2026-11-15: un reload() pegado al kill se pierde; se recarga al llegar su "gone".
    expect(win.webContents.reload).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: 'unresponsive', action: 'kill' }));
    gone('killed');
    expect(win.webContents.reload).toHaveBeenCalledTimes(1);
    advance(10_000); // el respaldo ya no recarga otra vez
    expect(win.webContents.reload).toHaveBeenCalledTimes(1);
  });

  it('WR-05b el cuelgue y su "gone" cuentan como una sola recuperación y avisan "unresponsive"', () => {
    const { win, onRecovered, onGiveUp, advance, gone } = setup();
    for (let i = 0; i < 3; i++) {
      win.emit('unresponsive');
      advance(10_000);
      gone('killed');
      win.webContents.emit('did-finish-load');
    }
    expect(win.webContents.reload).toHaveBeenCalledTimes(3);
    expect(onGiveUp).not.toHaveBeenCalled();
    expect(onRecovered).toHaveBeenLastCalledWith('unresponsive');
  });

  it('WR-06 si vuelve a responder antes de 10 s, no se toca', () => {
    const { win, advance } = setup();
    win.emit('unresponsive');
    advance(5_000);
    win.emit('responsive');
    advance(20_000);
    expect(win.webContents.forcefullyCrashRenderer).not.toHaveBeenCalled();
    expect(win.webContents.reload).not.toHaveBeenCalled();
  });

  it('WR-07 ventana destruida: no hace nada y no lanza', () => {
    const { win, gone, advance } = setup();
    win.destroyed = true;
    expect(() => gone()).not.toThrow();
    win.emit('unresponsive');
    advance(20_000);
    expect(win.webContents.reload).not.toHaveBeenCalled();
    expect(win.webContents.forcefullyCrashRenderer).not.toHaveBeenCalled();
  });

  it('WR-08 tras recargar, avisa al terminar de cargar (una vez por recuperación)', () => {
    const { win, onRecovered, gone } = setup();
    win.webContents.emit('did-finish-load');
    expect(onRecovered).not.toHaveBeenCalled(); // la carga inicial no es una recuperación
    gone('oom');
    win.webContents.emit('did-finish-load');
    win.webContents.emit('did-finish-load');
    expect(onRecovered).toHaveBeenCalledTimes(1);
    expect(onRecovered).toHaveBeenCalledWith('oom');
  });

  it('WR-09 un registro que falla no impide la recuperación', () => {
    const { win, gone } = setup({ log: () => { throw new Error('disco lleno'); } });
    expect(() => gone()).not.toThrow();
    expect(win.webContents.reload).toHaveBeenCalledTimes(1);
  });

  it('WR-11 si el "gone" del kill nunca llega, una caída real posterior igual se recupera', () => {
    const { win, advance, gone } = setup();
    win.emit('unresponsive');
    advance(10_000);
    expect(win.webContents.reload).not.toHaveBeenCalled();
    advance(5_000); // el kill no produjo "gone": recarga de respaldo
    expect(win.webContents.reload).toHaveBeenCalledTimes(1);
    advance(70_000);
    gone('crashed');
    expect(win.webContents.reload).toHaveBeenCalledTimes(2);
  });

  it('WR-10 formatRecoveryEntry: una línea JSON con fecha ISO', () => {
    const line = formatRecoveryEntry({ event: 'render-process-gone', reason: 'crashed' }, new Date('2026-11-15T16:00:00Z'));
    expect(line.endsWith('\n')).toBe(true);
    expect(line.trim().includes('\n')).toBe(false);
    expect(JSON.parse(line)).toEqual({ at: '2026-11-15T16:00:00.000Z', event: 'render-process-gone', reason: 'crashed' });
  });
});
