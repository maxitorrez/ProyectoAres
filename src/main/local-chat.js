// Charla corta con un modelo local de Ollama: 0 tokens del plan de Claude, sin herramientas.
// `fetchFn` se inyecta para probarlo sin Ollama.

import { ESCALATE_TOKEN, isEscalation } from '../core/chat-route.js';

export const LOCAL_RULES = [
  'Estás corriendo en un modelo local, sin herramientas: no podés abrir, leer ni cambiar archivos, ejecutar comandos ni buscar en internet.',
  `Si el Señor pide algo que necesite eso, o algo técnico que no sepas con seguridad, respondé solo ${ESCALATE_TOKEN} y nada más.`,
  'Para charla, saludos y preguntas simples respondé vos, en una a tres oraciones, sin markdown.',
].join(' ');

export function createLocalChat({
  fetchFn = globalThis.fetch, baseUrl = 'http://127.0.0.1:11434', model, persona = '',
  maxTurns = 6, keepAlive = '30m', numCtx = 4096,
}) {
  let history = []; // [{role, content}] alternando user/assistant
  const system = { role: 'system', content: `${persona} ${LOCAL_RULES}`.trim() };

  async function post(messages, signal) {
    let res;
    try {
      res = await fetchFn(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, messages, stream: false, think: false, keep_alive: keepAlive, options: { num_ctx: numCtx } }),
        signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      throw new Error(`Ollama no responde en ${baseUrl} (${err?.message ?? err})`);
    }
    let data = {};
    try { data = await res.json(); } catch { /* sin cuerpo */ }
    if (!res.ok) throw new Error(`Ollama respondió ${res.status}: ${data?.error ?? 'sin detalle'}`);
    return data;
  }

  async function reply(prompt, { signal } = {}) {
    const user = { role: 'user', content: prompt };
    const data = await post([system, ...history, user], signal);
    const text = String(data?.message?.content ?? '').trim();
    if (!text) throw new Error('El modelo local devolvió una respuesta vacía');
    if (!isEscalation(text)) {
      // Se guardan los turnos previos que entran junto al próximo pedido (maxTurns en total).
      const keep = Math.max(0, maxTurns - 1) * 2;
      history = keep ? [...history, user, { role: 'assistant', content: text }].slice(-keep) : [];
    }
    return text;
  }

  /** Carga el modelo en memoria (la primera respuesta en frío tarda ~15 s). */
  async function warm() {
    try { await post([], undefined); return true; } catch { return false; }
  }

  return {
    model, reply, warm,
    reset() { history = []; },
  };
}
