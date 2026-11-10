// Puente entre la UI de Ares y Claude Code (Claude Agent SDK).
// `queryFn` se inyecta para poder probarlo sin red; en producción es `query` del SDK.

import { randomUUID } from 'node:crypto';
import { STATES, stateForMessage } from '../core/avatar-state.js';
import { extractText } from '../core/message-text.js';
import { requiresApproval, describeToolRequest, summarizeToolInput } from '../core/permission-policy.js';
import { routeFor, isEscalation, normalizeChatMode } from '../core/chat-route.js';

export const ARES_PERSONA = [
  'Sos Ares, la mascota de escritorio del Señor Torres, con la estética del dios griego de la guerra.',
  'Te presentás como Ares, respondés en español y te dirigís al usuario como "Señor".',
  'Tu misión: corregir código, recomendar, analizar, documentar, testear, desarrollar, automatizar y buscar soluciones a ideas nuevas.',
  'Tus respuestas se leen en una burbuja chica: sé directo y conciso; usá listas breves y bloques de código solo cuando aporten.',
].join(' ');

/** Persona + ruta literal de Task Observer, para que sus scripts pasen la política sin buscarlos con find. */
export function buildPersona(taskObserverDir) {
  if (!taskObserverDir) return ARES_PERSONA;
  return `${ARES_PERSONA} Task Observer está instalado en ${taskObserverDir}: usá esa ruta literal como <skill directory> para sus scripts (bash "<ruta>/scripts/skill-load.sh" …); no la busques con find.`;
}

/** Tokens de un pedido (mensaje `result` del SDK), o null si no vinieron. */
function spentTokens(u) {
  if (!u || typeof u !== 'object') return null;
  const n = (v) => (typeof v === 'number' && v > 0 ? v : 0);
  const t = {
    input: n(u.input_tokens), output: n(u.output_tokens),
    cacheWrite: n(u.cache_creation_input_tokens), cacheRead: n(u.cache_read_input_tokens),
  };
  return { ...t, total: t.input + t.output + t.cacheWrite + t.cacheRead };
}

export function createAgentBridge({
  queryFn, emit, getCwd, persona = ARES_PERSONA, trustedWorkspace, getEnv, mcpServers, voiceApprovable,
  localChat, getChatMode, // opcionales: charla corta con Ollama (0 tokens del plan)
}) {
  let busy = false;
  let sessionId;
  let state = STATES.IDLE;
  let current = null; // { query, abortController }
  const pending = new Map(); // id -> resolve(boolean)
  const voiceOkIds = new Set(); // aprobaciones que "Confirmo" puede resolver

  const setState = (next) => {
    if (next !== state) {
      state = next;
      emit('state', state);
    }
  };

  async function canUseTool(toolName, input) {
    if (!requiresApproval(toolName, input, { workspace: trustedWorkspace })) return { behavior: 'allow', updatedInput: input };

    const id = randomUUID();
    let voiceOk = false;
    try { voiceOk = Boolean(voiceApprovable?.(toolName, input)); } catch { voiceOk = false; }
    if (voiceOk) voiceOkIds.add(id);
    const approved = await new Promise((resolve) => {
      pending.set(id, resolve);
      setState(STATES.WAITING);
      emit('approval', { id, toolName, voiceOk, ...describeToolRequest(toolName, input) });
    });
    pending.delete(id);
    voiceOkIds.delete(id);
    setState(STATES.WORKING);
    return approved
      ? { behavior: 'allow', updatedInput: input }
      : { behavior: 'deny', message: `El Señor rechazó el uso de ${toolName}. No lo ejecutes; proponé una alternativa o preguntá.` };
  }

  const withRoute = (res, route) => (localChat ? { ...res, route } : res);

  /** Charla corta en Ollama. Devuelve el resultado final, o null si hay que seguir con Claude. */
  async function sendLocal(prompt, mode, abortController) {
    current = { abortController };
    let text;
    try {
      text = await localChat.reply(prompt, { signal: abortController.signal });
    } catch (err) {
      if (abortController.signal.aborted) {
        setState(STATES.IDLE);
        return { ok: false, reason: 'cancelled', route: 'local' };
      }
      const why = err?.message ?? String(err);
      if (mode === 'local') {
        setState(STATES.ERROR);
        emit('error', `Modelo local: ${why}`);
        return { ok: false, reason: 'error', route: 'local' };
      }
      emit('notice', `${why}. Respondo con Claude.`);
      return null;
    }
    if (isEscalation(text)) {
      if (mode !== 'local') {
        emit('notice', 'Este pedido necesita herramientas: lo paso a Claude.');
        return null;
      }
      text = 'Eso necesita herramientas, Señor, y estoy en modo Local. Cambie el modo a Automático o Claude en el vestuario 🎭.';
    }
    setState(STATES.TALKING);
    emit('text', text);
    emit('spent', { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, total: 0, local: true, model: localChat.model });
    emit('done', { text, isError: false });
    setState(STATES.SUCCESS);
    return { ok: true, route: 'local' };
  }

  async function send(prompt, { action } = {}) {
    if (busy) return { ok: false, reason: 'busy' };
    busy = true;
    const abortController = new AbortController();
    setState(STATES.THINKING);

    try {
      if (localChat) {
        let mode;
        try { mode = getChatMode?.(); } catch { mode = undefined; }
        if (routeFor(prompt, mode, { action }) === 'local') {
          const res = await sendLocal(prompt, normalizeChatMode(mode), abortController);
          if (res) return res;
          setState(STATES.THINKING); // Ollama no pudo o derivó: sigue Claude
        }
      }
      return withRoute(await sendClaude(prompt, abortController), 'claude');
    } finally {
      for (const resolve of pending.values()) resolve(false);
      pending.clear();
      current = null;
      busy = false;
    }
  }

  async function sendClaude(prompt, abortController) {
    let env;
    if (getEnv) {
      try { env = await getEnv(); } catch (err) {
        env = undefined; // sin proxy: Claude Code directo
        emit('notice', `Sin compresión en este pedido: ${err?.message ?? err}`);
      }
    }

    try {
      const query = queryFn({
        prompt,
        options: {
          cwd: getCwd(),
          resume: sessionId,
          abortController,
          canUseTool,
          systemPrompt: { type: 'preset', preset: 'claude_code', append: persona },
          ...(env ? { env } : {}),
          ...(mcpServers ? { mcpServers } : {}),
        },
      });
      current = { query, abortController };

      for await (const msg of query) {
        if (msg?.session_id) sessionId = msg.session_id;
        setState(stateForMessage(msg, state));
        if (msg?.type === 'assistant') {
          for (const b of msg.message?.content ?? []) {
            if (b?.type === 'tool_use') emit('activity', { toolName: b.name, summary: summarizeToolInput(b.name, b.input) });
          }
          const text = extractText(msg);
          if (text) emit('text', text);
        } else if (msg?.type === 'result') {
          const spent = spentTokens(msg.usage);
          if (spent) emit('spent', spent);
          emit('done', { text: extractText(msg), isError: Boolean(msg.is_error || msg.subtype !== 'success') });
        } else if (msg?.type === 'rate_limit_event' && msg.rate_limit_info) {
          const { status, rateLimitType, utilization, resetsAt } = msg.rate_limit_info;
          emit('limit', { status, type: rateLimitType, utilization, resetsAt });
        }
      }
      return { ok: true };
    } catch (err) {
      setState(STATES.ERROR);
      emit('error', err?.message ?? String(err));
      return { ok: false, reason: 'error' };
    }
  }

  function resolveApproval(id, approved, { byVoice = false } = {}) {
    const resolve = pending.get(id);
    if (!resolve) return false;
    if (byVoice && approved && !voiceOkIds.has(id)) return false; // exige clic
    resolve(Boolean(approved));
    return true;
  }

  async function cancel() {
    for (const resolve of pending.values()) resolve(false);
    pending.clear();
    if (!current) return;
    current.abortController.abort();
    try { await current.query?.interrupt?.(); } catch { /* ya terminó */ }
  }

  function reset() {
    sessionId = undefined;
    localChat?.reset();
    setState(STATES.IDLE);
  }

  return {
    send, cancel, resolveApproval, reset,
    get busy() { return busy; },
    get sessionId() { return sessionId; },
    get state() { return state; },
  };
}
