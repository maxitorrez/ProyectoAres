// Transiciones de interfaz con Motion: panel de chat, burbuja corta y mensajes nuevos.
// Lógica pura: `animate` se inyecta (window.Motion.animate en el renderer). Sin Motion,
// o con "reducir movimiento", muestra y oculta al instante. Las salidas son más rápidas
// que las entradas, y una entrada nueva cancela la salida en curso.

export const PRESETS = {
  panelIn:  { keyframes: { opacity: [0, 1], scale: [0.96, 1], y: [10, 0] }, options: { type: 'spring', visualDuration: 0.26, bounce: 0.12 } },
  panelOut: { keyframes: { opacity: 0, scale: 0.97, y: 8 }, options: { duration: 0.15, ease: 'easeIn' } },
  toastIn:  { keyframes: { opacity: [0, 1], scale: [0.9, 1], y: [6, 0] }, options: { type: 'spring', visualDuration: 0.24, bounce: 0.2 } },
  toastOut: { keyframes: { opacity: 0, y: -4 }, options: { duration: 0.14, ease: 'easeIn' } },
  msgIn:    { keyframes: { opacity: [0, 1], y: [6, 0] }, options: { duration: 0.2, ease: 'easeOut' } },
};

export function createTransitions({ animate, reducedMotion = () => false } = {}) {
  const running = new WeakMap(); // elemento → { anim, hiding }

  const canAnimate = () => typeof animate === 'function' && !reducedMotion();
  const clearStyle = (el) => { el.style.opacity = ''; el.style.transform = ''; };

  function stop(el) {
    const r = running.get(el);
    if (!r) return;
    running.delete(el);
    try { r.anim?.stop?.(); } catch { /* ya terminó */ }
  }

  function run(el, name, hiding) {
    if (!canAnimate()) return null;
    try {
      const { keyframes, options } = PRESETS[name];
      const anim = animate(el, keyframes, options);
      const entry = { anim, hiding };
      running.set(el, entry);
      return entry;
    } catch {
      clearStyle(el);
      return null;
    }
  }

  function show(el, name = 'panelIn') {
    stop(el);
    el.hidden = false;
    if (!run(el, name, false)) clearStyle(el);
  }

  function hide(el, name = 'panelOut') {
    if (el.hidden) { stop(el); return Promise.resolve(); }
    stop(el);
    const entry = run(el, name, true);
    const finish = () => {
      if (entry && running.get(el) !== entry) return; // otra transición tomó el control
      running.delete(el);
      el.hidden = true;
      clearStyle(el);
    };
    if (!entry) { finish(); return Promise.resolve(); }
    return Promise.resolve(entry.anim?.finished).then(finish, finish);
  }

  function enter(el, name = 'msgIn') {
    run(el, name, false);
  }

  const isShown = (el) => !el.hidden && !running.get(el)?.hiding;

  return { show, hide, enter, isShown };
}
