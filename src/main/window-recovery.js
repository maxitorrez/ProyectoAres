// Recuperación de la ventana de Ares cuando el renderer muere o se cuelga.
// Incidente 2026-11-12: el proceso principal siguió vivo sin renderer y Ares quedó mudo
// hasta reiniciarlo. Sin dependencias de Electron: recibe la ventana y la vigila.

/** Una línea JSON por evento, con la fecha en ISO, para `ares-recovery.log`. */
export function formatRecoveryEntry(entry, date = new Date()) {
  return `${JSON.stringify({ at: date.toISOString(), ...entry })}\n`;
}

/**
 * @param {object} o
 * @param {(entry: object) => void} [o.log] registra cada evento (si falla, se ignora)
 * @param {() => void} [o.onGiveUp] demasiadas caídas seguidas: no se recarga más
 * @param {(reason: string) => void} [o.onRecovered] la ventana volvió a cargar tras una recuperación
 * @param {() => boolean} [o.isQuitting] la app se está cerrando: no recuperar
 */
export function createWindowRecovery({
  log = () => {},
  onGiveUp = () => {},
  onRecovered = () => {},
  isQuitting = () => false,
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  maxRecoveries = 3,
  periodMs = 60_000,
  hangMs = 10_000,
  killEchoMs = 5_000,
} = {}) {
  let recent = [];
  let gaveUp = false;
  let pendingReason = null; // motivo de la última recarga, hasta que termine de cargar
  let hangTimer = null;
  // Tras matar un renderer colgado, un reload() inmediato se pierde (humo real 2026-11-15):
  // se recarga cuando llega su "gone", o por respaldo si no llega en killEchoMs (WR-11).
  let killFallback = null;

  const safeLog = (entry) => { try { log(entry); } catch { /* el registro nunca frena la recuperación */ } };

  /** ¿Queda cupo de recuperaciones en el último período? Si no, se rinde una sola vez. */
  const allowRecovery = () => {
    const t = now();
    recent = recent.filter((x) => t - x < periodMs);
    if (recent.length >= maxRecoveries) {
      if (!gaveUp) {
        gaveUp = true;
        safeLog({ event: 'recovery', action: 'give-up', recoveries: recent.length, periodMs });
        try { onGiveUp(); } catch { /* sin aviso */ }
      }
      return false;
    }
    recent.push(t);
    return true;
  };

  function attach(win) {
    const wc = win.webContents;
    const alive = () => !win.isDestroyed() && !isQuitting();
    const reload = (reason) => { pendingReason = reason; wc.reload(); };

    wc.on('render-process-gone', (_e, details = {}) => {
      const { reason = 'unknown', exitCode } = details;
      if (killFallback) { // el "gone" de nuestro propio kill: ya contado y registrado
        clearTimer(killFallback);
        killFallback = null;
        if (alive()) reload('unresponsive');
        return;
      }
      if (reason === 'clean-exit' || !alive()) return;
      if (!allowRecovery()) return;
      safeLog({ event: 'render-process-gone', reason, exitCode, action: 'reload' });
      reload(reason);
    });

    win.on('unresponsive', () => {
      clearTimer(hangTimer);
      hangTimer = setTimer(() => {
        hangTimer = null;
        if (!alive() || killFallback || !allowRecovery()) return;
        safeLog({ event: 'unresponsive', hangMs, action: 'kill' });
        killFallback = setTimer(() => {
          killFallback = null;
          if (alive()) reload('unresponsive');
        }, killEchoMs);
        wc.forcefullyCrashRenderer();
      }, hangMs);
    });

    win.on('responsive', () => { clearTimer(hangTimer); hangTimer = null; });

    wc.on('did-finish-load', () => {
      if (pendingReason === null) return;
      const reason = pendingReason;
      pendingReason = null;
      try { onRecovered(reason); } catch { /* sin aviso */ }
    });
  }

  return { attach };
}
