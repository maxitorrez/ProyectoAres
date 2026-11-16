// Puente entre la UI de Ares y Claude Code (Claude Agent SDK).
// `queryFn` se inyecta para poder probarlo sin red; en producción es `query` del SDK.

import { randomUUID } from 'node:crypto';
import { STATES, stateForMessage } from '../core/avatar-state.js';
import { extractText } from '../core/message-text.js';
import { requiresApproval, describeToolRequest, summarizeToolInput } from '../core/permission-policy.js';
import { routeFor, isEscalation, normalizeChatMode } from '../core/chat-route.js';
import { describeAction } from '../core/actions.js';
import { capabilityLevel } from '../core/capabilities.js';

const PENDING_MS = 120_000; // una aclaración vale 2 minutos
const LOCAL_ONLY_TEXT = 'Eso necesita a Claude, Señor, y estoy en modo Local. Cambie el modo a Automático o Claude en el vestuario 🎭.';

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
  router, runner, now = Date.now, // opcionales: Task Router y acciones locales (2026-11-15)
  shared, // opcional: memoria compartida local ↔ Claude (etapa 3)
}) {
  let pendingAsk = null; // { pending, at }: aclaración en curso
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

  /** Burbuja de aprobación; resuelve true/false. `voiceOk` = «Confirmo» la puede aprobar. */
  async function askApproval({ toolName, title, detail, voiceOk = false }) {
    const id = randomUUID();
    if (voiceOk) voiceOkIds.add(id);
    const approved = await new Promise((resolve) => {
      pending.set(id, resolve);
      setState(STATES.WAITING);
      emit('approval', { id, toolName, voiceOk: Boolean(voiceOk), title, detail });
    });
    pending.delete(id);
    voiceOkIds.delete(id);
    setState(STATES.WORKING);
    return approved;
  }

  async function canUseTool(toolName, input) {
    if (!requiresApproval(toolName, input, { workspace: trustedWorkspace })) return { behavior: 'allow', updatedInput: input };

    let voiceOk = false;
    try { voiceOk = Boolean(voiceApprovable?.(toolName, input)); } catch { voiceOk = false; }
    const approved = await askApproval({ toolName, voiceOk, ...describeToolRequest(toolName, input) });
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
    shared?.recordChat(prompt, text);
    return { ok: true, route: 'local' };
  }

  /** Respuesta local sin modelo (aclaración, motivo, resultado de una acción). */
  function say(text, { route, ok = true, spentModel } = {}) {
    setState(STATES.TALKING);
    emit('text', text);
    if (spentModel) emit('spent', { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, total: 0, local: true, model: spentModel });
    emit('done', { text, isError: false });
    setState(ok ? STATES.SUCCESS : STATES.ERROR);
    return { ok: true, route };
  }

  async function runLocalAction(d) {
    setState(STATES.WORKING);
    const desc = describeAction(d.action, d.params);
    emit('activity', { toolName: d.action, summary: desc.detail.replace(/\s*\n\s*/g, ' ') });
    const res = await runner.run(d.action, d.params, { actionId: randomUUID() });
    if (!res.missing) shared?.recordAction({ action: d.action, params: res.params ?? d.params, ok: Boolean(res.ok), text: res.text, data: res.data });
    if (res.missing) {
      pendingAsk = { pending: { action: d.action, params: d.params, missing: res.missing }, at: now() };
      return { ...say(res.text, { route: 'clarify' }), action: d.action };
    }
    const text = res.ok ? `✅ ${res.text}` : res.rejected ? res.text : `⚠️ ${res.text}`;
    const model = d.source === 'rules' ? 'reglas' : (localChat?.model ?? 'local');
    const out = say(text, { route: 'action', ok: Boolean(res.ok || res.rejected), spentModel: model });
    if (res.rejected) setState(STATES.IDLE);
    return { ...out, action: d.action, result: { ok: Boolean(res.ok) } };
  }

  /** Pedido de varios pasos (etapa 4): una sola aprobación; se detiene al primer paso fallido. */
  async function runPlan(steps) {
    const lines = steps.map((s, i) => {
      const d = describeAction(s.action, s.params);
      return `${i + 1}) ${d.title}: ${d.detail.replace(/\s*\n\s*/g, ' ')}`;
    });
    setState(STATES.TALKING);
    emit('text', `Voy a:\n${lines.join('\n')}`);
    const clicks = steps.filter((s) => capabilityLevel(s.action) === 'click').length;
    const approved = await askApproval({
      toolName: 'ares_plan',
      title: `Plan de ${steps.length} pasos`,
      detail: `${lines.join('\n')}${clicks ? `\n(${clicks === 1 ? 'el paso de borrar o cerrar pide' : 'los pasos de borrar o cerrar piden'} además su clic)` : ''}`,
      voiceOk: true,
    });
    if (!approved) {
      const out = say('No hice ninguno de los pasos: el plan no fue aprobado.', { route: 'plan' });
      setState(STATES.IDLE);
      return { ...out, result: { ok: false, rejected: true } };
    }
    const results = [];
    let failed = false;
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      if (failed) { results.push(`⏭️ ${lines[i]} (no lo hice)`); continue; }
      setState(STATES.WORKING);
      emit('activity', { toolName: s.action, summary: lines[i] });
      let res;
      try {
        res = await runner.run(s.action, s.params, { actionId: randomUUID(), preApproved: capabilityLevel(s.action) !== 'click' });
      } catch (err) {
        res = { ok: false, text: err?.message ?? String(err) };
      }
      shared?.recordAction({ action: s.action, params: res.params ?? s.params, ok: Boolean(res.ok), text: res.text, data: res.data });
      if (res.ok) results.push(`✅ ${i + 1}) ${res.text}`);
      else { failed = true; results.push(`${res.rejected ? '✖️' : '⚠️'} ${i + 1}) ${res.text}`); }
    }
    const out = say(results.join('\n'), { route: 'plan', ok: !failed, spentModel: 'reglas' });
    return { ...out, result: { ok: !failed } };
  }

  /** Task Router: resuelve en local o devuelve null para seguir con Claude. */
  async function sendRouted(prompt, abortController) {
    let mode;
    try { mode = normalizeChatMode(getChatMode?.()); } catch { mode = normalizeChatMode(undefined); }
    let d = null;
    if (pendingAsk && now() - pendingAsk.at < PENDING_MS) {
      try { d = router.fill(pendingAsk.pending, prompt) ?? null; } catch { d = null; }
    }
    pendingAsk = null;
    if (!d) {
      try { d = await router.route(prompt, mode); } catch { d = { kind: 'claude' }; }
    }
    switch (d?.kind) {
      case 'action':
        return runLocalAction(d);
      case 'plan':
        return runPlan(d.steps);
      case 'clarify':
        if (d.pending) pendingAsk = { pending: d.pending, at: now() };
        return say(d.question, { route: 'clarify' });
      case 'invalid':
        return say(`⚠️ ${d.reason}`, { route: 'invalid' });
      case 'local-only':
        return say(LOCAL_ONLY_TEXT, { route: 'local' });
      case 'chat':
        if (localChat) {
          const res = await sendLocal(prompt, mode, abortController);
          if (res) return res;
          setState(STATES.THINKING);
        }
        return null;
      default:
        return null;
    }
  }

  async function send(prompt, { action } = {}) {
    if (busy) return { ok: false, reason: 'busy' };
    busy = true;
    const abortController = new AbortController();
    setState(STATES.THINKING);

    try {
      if (router && runner && !action) {
        const res = await sendRouted(prompt, abortController);
        if (res) return res;
      } else if (localChat) {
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

    // Etapa 3: lo ocurrido en local desde la última respuesta de Claude va antes, como datos.
    const context = shared?.takeForClaude() ?? '';
    let finalText = '';
    try {
      const query = queryFn({
        prompt: context ? `${context}\n\n${prompt}` : prompt,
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
          finalText = extractText(msg);
          emit('done', { text: finalText, isError: Boolean(msg.is_error || msg.subtype !== 'success') });
        } else if (msg?.type === 'rate_limit_event' && msg.rate_limit_info) {
          const { status, rateLimitType, utilization, resetsAt } = msg.rate_limit_info;
          emit('limit', { status, type: rateLimitType, utilization, resetsAt });
        }
      }
      shared?.recordClaude(prompt, finalText);
      if (finalText) { try { localChat?.remember?.(prompt, finalText); } catch { /* sin memoria local */ } }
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
    pendingAsk = null;
    shared?.reset();
    localChat?.reset();
    setState(STATES.IDLE);
  }

  return {
    send, cancel, resolveApproval, reset, askApproval,
    peekShared: () => shared?.peek() ?? [],
    get busy() { return busy; },
    get sessionId() { return sessionId; },
    get state() { return state; },
  };
}
