import { describe, it, expect, vi } from 'vitest';
import { createHotkey, HOTKEY } from '../src/main/hotkey.js';

// Pedido del Señor 2026-11-15: llamar a Ares con Ctrl+0 desde cualquier ventana.
function fakeShortcut({ taken = false, throws = false } = {}) {
  const map = new Map();
  return {
    map,
    register: vi.fn((acc, fn) => {
      if (throws) throw new Error('acelerador inválido');
      if (taken) return false;
      map.set(acc, fn);
      return true;
    }),
    unregister: vi.fn((acc) => map.delete(acc)),
    isRegistered: (acc) => map.has(acc),
  };
}

describe('hotkey (atajo global)', () => {
  it('HK-01 el atajo es Ctrl+0', () => {
    expect(HOTKEY).toBe('CommandOrControl+0');
  });

  it('HK-02 registra el atajo y al pulsarlo llama a onPress', () => {
    const shortcut = fakeShortcut();
    const onPress = vi.fn();
    const hk = createHotkey({ shortcut, onPress });
    expect(hk.register()).toEqual({ ok: true, accelerator: 'CommandOrControl+0' });
    shortcut.map.get('CommandOrControl+0')();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('HK-03 si otra aplicación ya lo usa, informa el motivo sin lanzar', () => {
    const log = vi.fn();
    const hk = createHotkey({ shortcut: fakeShortcut({ taken: true }), onPress: () => {}, log });
    expect(hk.register()).toEqual({ ok: false, accelerator: 'CommandOrControl+0', reason: 'taken' });
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: 'hotkey', action: 'taken' }));
  });

  it('HK-04 un error de Electron al registrar no rompe el arranque', () => {
    const hk = createHotkey({ shortcut: fakeShortcut({ throws: true }), onPress: () => {} });
    expect(hk.register()).toEqual({ ok: false, accelerator: 'CommandOrControl+0', reason: 'acelerador inválido' });
  });

  it('HK-05 unregister libera solo su atajo, y no falla si nunca se registró', () => {
    const shortcut = fakeShortcut();
    const hk = createHotkey({ shortcut, onPress: () => {} });
    expect(() => hk.unregister()).not.toThrow();
    expect(shortcut.unregister).not.toHaveBeenCalled();
    hk.register();
    hk.unregister();
    expect(shortcut.unregister).toHaveBeenCalledWith('CommandOrControl+0');
    expect(shortcut.isRegistered('CommandOrControl+0')).toBe(false);
  });

  it('HK-06 un error dentro de onPress no se propaga a Electron', () => {
    const shortcut = fakeShortcut();
    const log = vi.fn();
    createHotkey({ shortcut, onPress: () => { throw new Error('ventana destruida'); }, log }).register();
    expect(() => shortcut.map.get('CommandOrControl+0')()).not.toThrow();
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: 'hotkey', action: 'press-failed' }));
  });

  it('HK-07 pulsaciones repetidas en menos de 250 ms cuentan como una (tecla mantenida)', () => {
    let t = 0;
    const shortcut = fakeShortcut();
    const onPress = vi.fn();
    createHotkey({ shortcut, onPress, now: () => t }).register();
    const press = shortcut.map.get('CommandOrControl+0');
    press(); t += 100; press(); t += 100; press();
    expect(onPress).toHaveBeenCalledTimes(1);
    t += 300; press();
    expect(onPress).toHaveBeenCalledTimes(2);
  });
});
