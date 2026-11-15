// Atajo global para llamar a Ares desde cualquier ventana (pedido del Señor 2026-11-15: Ctrl+0).
// Recibe `globalShortcut` de Electron (o un doble en pruebas).

export const HOTKEY = 'CommandOrControl+0';
const REPEAT_MS = 250; // Windows repite la tecla mantenida: una pulsación, una acción

export function createHotkey({ shortcut, onPress, log = () => {}, accelerator = HOTKEY, now = Date.now }) {
  let registered = false;
  let lastPress = -Infinity;
  const safeLog = (entry) => { try { log(entry); } catch { /* sin registro */ } };

  const handler = () => {
    const t = now();
    if (t - lastPress < REPEAT_MS) return;
    lastPress = t;
    try { onPress(); } catch (err) { safeLog({ event: 'hotkey', action: 'press-failed', error: err?.message ?? String(err) }); }
  };

  return {
    register() {
      try {
        registered = shortcut.register(accelerator, handler) === true;
      } catch (err) {
        const reason = err?.message ?? String(err);
        safeLog({ event: 'hotkey', action: 'error', accelerator, reason });
        return { ok: false, accelerator, reason };
      }
      if (registered) return { ok: true, accelerator };
      safeLog({ event: 'hotkey', action: 'taken', accelerator });
      return { ok: false, accelerator, reason: 'taken' };
    },
    unregister() {
      if (!registered) return;
      registered = false;
      try { shortcut.unregister(accelerator); } catch { /* la app se cierra igual */ }
    },
  };
}
