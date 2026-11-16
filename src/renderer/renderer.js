import { renderMarkdown, escapeHtml } from '../core/markdown.js';
import { QUICK_ACTIONS } from '../core/quick-actions.js';
import { SKINS, PIXEL_LEVELS, normalizeAppearance } from '../core/appearance.js';
import { SKIN_MARKUP } from './skins/index.js';
import { VOICE_RATES, VOICE_TIMBRES, normalizeVoice } from '../core/voice-config.js';
import { createSpeaker } from './speaker.js';
import { createMic } from './mic.js';
import { normalizeListen } from '../core/voice-commands.js';
import { micAction, hasAudioInput, showMicButton } from '../core/mic-policy.js';
import { listenDevices, sameDevices } from '../core/mic-devices.js';
import { renderUsagePanel, limitNotice } from '../core/usage-panel.js';
import { formatTokens } from '../core/usage-report.js';
import { CHAT_MODES, normalizeChatMode } from '../core/chat-route.js';
import { createTransitions } from '../core/transitions.js';

const api = window.ares;
const $ = (id) => document.getElementById(id);
const stage = $('stage');
const panel = $('panel');
const toast = $('toast');
const messages = $('messages');
const input = $('input');
const sendBtn = $('send');
const stopBtn = $('stop');

// Motion (window.Motion, cargado en index.html). Sin él, o con "reducir movimiento", todo es instantáneo.
const fx = createTransitions({
  animate: window.Motion?.animate,
  reducedMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
});

let busy = false;
let lastAresText = '';
let idleTimer;
let toastTimer;

/* ---------- Estado del personaje ---------- */
function setState(state) {
  clearTimeout(idleTimer);
  stage.dataset.state = state;
  if (state === 'success' || state === 'error') {
    idleTimer = setTimeout(() => { if (!busy) stage.dataset.state = 'idle'; }, 3200);
  }
}

/* ---------- Apariencia (vestuario y pixelado) ---------- */
const skinRoot = $('skin-root');
const wardrobe = $('wardrobe');
const wardrobeToggle = $('wardrobe-toggle');
let appearance = normalizeAppearance(null);

function applyAppearance(next) {
  appearance = normalizeAppearance(next, appearance);
  if (stage.dataset.skin !== appearance.skin || !skinRoot.firstElementChild) {
    skinRoot.innerHTML = SKIN_MARKUP[appearance.skin]; // marcado estático propio (tests/skins.test.js SK-04)
  }
  stage.dataset.skin = appearance.skin;
  stage.dataset.pixel = appearance.pixel;
  for (const b of wardrobe.querySelectorAll('[data-skin]')) b.setAttribute('aria-pressed', String(b.dataset.skin === appearance.skin));
  for (const b of wardrobe.querySelectorAll('[data-pixel]')) b.setAttribute('aria-pressed', String(b.dataset.pixel === appearance.pixel));
}

async function chooseAppearance(change) {
  applyAppearance(change); // vista inmediata
  const saved = await api.setAppearance(appearance);
  if (saved) applyAppearance(saved);
}

function addOption(container, label, title, data, onPick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'w-opt';
  b.textContent = label;
  b.title = title;
  Object.assign(b.dataset, data);
  b.addEventListener('click', onPick);
  container.append(b);
}

for (const s of SKINS) addOption($('skin-options'), s.label, s.hint, { skin: s.id }, () => chooseAppearance({ skin: s.id }));
for (const p of PIXEL_LEVELS) addOption($('pixel-options'), p.label, p.label, { pixel: p.id }, () => chooseAppearance({ pixel: p.id }));

/* ---------- Voz (TTS) ---------- */
const voiceToggle = $('voice-toggle');
const volumeInput = $('volume');
let voice = normalizeVoice(null);
let voiceErrorShown = false;

const speaker = createSpeaker({
  api,
  getVoice: () => voice,
  onSpeaking: (on) => { stage.dataset.speaking = String(on); },
  onError: (err) => {
    if (voiceErrorShown) return; // un aviso por sesión, no uno por frase
    voiceErrorShown = true;
    addMessage('activity', `ℹ️ Voz: ${escapeHtml(err?.message ?? String(err))}`);
  },
});

function applyVoice(next) {
  voice = normalizeVoice(next, voice);
  voiceToggle.textContent = voice.enabled ? '🔊' : '🔇';
  voiceToggle.setAttribute('aria-pressed', String(voice.enabled));
  volumeInput.value = String(voice.volume);
  for (const b of wardrobe.querySelectorAll('[data-rate]')) b.setAttribute('aria-pressed', String(b.dataset.rate === voice.rate));
  for (const b of wardrobe.querySelectorAll('[data-timbre]')) b.setAttribute('aria-pressed', String(b.dataset.timbre === voice.timbre));
}

async function chooseVoice(change) {
  applyVoice(change);
  if (!voice.enabled) speaker.stop();
  const saved = await api.setVoice(voice);
  if (saved) applyVoice(saved);
}

// Al elegir un timbre, Ares lo dice en voz alta para que el Señor lo compare.
for (const t of VOICE_TIMBRES) {
  addOption($('timbre-options'), t.label, t.title, { timbre: t.id }, async () => {
    speaker.stop();
    await chooseVoice({ timbre: t.id });
    speaker.say('A sus órdenes, Señor.');
  });
}
for (const r of VOICE_RATES) addOption($('rate-options'), r.label, `Velocidad ${r.label.toLowerCase()}`, { rate: r.id }, () => chooseVoice({ rate: r.id }));
voiceToggle.addEventListener('click', () => chooseVoice({ enabled: !voice.enabled }));
volumeInput.addEventListener('input', () => { speaker.setVolume(Number(volumeInput.value)); });
volumeInput.addEventListener('change', () => chooseVoice({ volume: Number(volumeInput.value) }));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') speaker.stop(); });

/* ---------- Cerebro: quién responde (local / Claude) ---------- */
let chatMode = 'auto';
function applyChatMode(next) {
  chatMode = normalizeChatMode(next, chatMode);
  for (const b of wardrobe.querySelectorAll('[data-chatmode]')) b.setAttribute('aria-pressed', String(b.dataset.chatmode === chatMode));
}
for (const m of CHAT_MODES) {
  addOption($('chatmode-options'), m.label, m.title, { chatmode: m.id }, async () => {
    applyChatMode(m.id);
    applyChatMode(await api.setChatMode(m.id));
  });
}

/* ---------- Inicio con Windows (2026-11-15) ---------- */
function applyAutostart(on) {
  for (const b of wardrobe.querySelectorAll('[data-autostart]')) b.setAttribute('aria-pressed', String((b.dataset.autostart === 'on') === on));
}
for (const [id, label, title] of [['on', 'Encendido', 'Ares arranca al iniciar Windows'], ['off', 'Apagado', 'Ares se abre solo a mano']]) {
  addOption($('autostart-options'), label, title, { autostart: id }, async () => {
    applyAutostart(id === 'on');
    applyAutostart(await api.setAutostart(id === 'on'));
  });
}

/* ---------- Escucha (etapas 3 y 4) ---------- */
const micBtn = $('mic');
const LISTEN_OPTIONS = [
  { id: 'off', label: 'Apagada', title: 'Ares no usa el micrófono' },
  { id: 'push', label: 'Pulsar 🎤', title: 'Clic en 🎤 para grabar y otra vez para enviar' },
  { id: 'wake', label: '«Oye Ares»', title: 'Escucha continua: diga «Ares» u «Oye Ares» y su pedido. Órdenes: pausa, seguí, terminar, confirmo' },
];
let listen = normalizeListen(null);
let wakeAvailable = false;
let recording = false;
let paused = false; // "pausa": solo atiende "seguí"
let followUpUntil = 0; // tras "Ares" solo, la siguiente frase es el pedido
let pendingApproval = null; // { id, voiceOk, decide }

const mic = createMic({
  onLevel: (v) => micBtn.style.setProperty('--lvl', String(Math.min(1, v * 3))),
  onSegment: (seg) => onHeard(seg),
  onError: (err) => {
    recording = false;
    micBtn.setAttribute('aria-pressed', 'false');
    stage.dataset.listening = 'false';
    // Sin micrófono conectado no es un error: se espera a que aparezca uno (devicechange).
    if (err?.name === 'NotFoundError') { $('listen-hint').textContent = '· sin micrófono'; return; }
    addMessage('activity', `ℹ️ Micrófono: ${escapeHtml(err?.message ?? String(err))}`);
  },
  onEnded: () => syncListening(), // desconectado o cambiado: se reengancha a los que haya
});

function applyListen(next) {
  listen = normalizeListen(next, listen);
  for (const b of wardrobe.querySelectorAll('[data-listen]')) b.setAttribute('aria-pressed', String(b.dataset.listen === listen.mode));
  micBtn.hidden = !showMicButton(listen.mode);
  $('listen-hint').textContent = listen.mode === 'wake' && !wakeAvailable ? '· falta Vosk' : '';
}

// Escucha autónoma: al abrir, al conectar/desconectar micrófonos y si la pista muere.
let syncing = Promise.resolve();
function syncListening() {
  syncing = syncing.then(async () => {
    let hasMic = true;
    let wanted = [{ deviceId: 'default', label: '' }];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      hasMic = hasAudioInput(devices);
      wanted = listenDevices(devices);
    } catch { /* se intenta igual con el predeterminado */ }
    const ids = wanted.map((d) => d.deviceId);
    const action = micAction({
      mode: listen.mode, wakeAvailable, recording, hasMic, listening: mic.mode === 'listen', trackLive: mic.live,
      devicesChanged: mic.mode === 'listen' && !sameDevices(mic.devices, ids),
    });
    if (action === 'stop' || action === 'restart') {
      mic.stopListening();
      stage.dataset.listening = 'false';
    }
    if (action === 'start' || action === 'restart') {
      if (await mic.startListening(ids.length ? ids : ['default'])) {
        stage.dataset.listening = 'true';
        const names = mic.labels.map((l) => l.replace(/^(Default|Predeterminado) - /i, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, ''));
        $('listen-hint').textContent = names.length ? `· ${names.length > 1 ? `${names.length} micrófonos: ` : ''}${names.join(', ').slice(0, 60)}` : '';
        $('listen-hint').title = names.join('\n');
        // Sin permiso previo, Chromium no da los ids reales hasta abrir uno: con el permiso ya dado,
        // se vuelve a mirar para sumar los demás micrófonos.
        if (ids.length === 1 && ids[0] === 'default') {
          const now = listenDevices(await navigator.mediaDevices.enumerateDevices().catch(() => []));
          if (now.length && !sameDevices(now.map((d) => d.deviceId), ids)) queueMicrotask(() => syncListening());
        }
      }
    }
    if (!hasMic && listen.mode === 'wake') $('listen-hint').textContent = '· sin micrófono';
  }).catch((err) => console.warn('micrófono:', err));
  return syncing;
}
navigator.mediaDevices.addEventListener('devicechange', () => syncListening());

async function chooseListen(change) {
  applyListen(change);
  const saved = await api.setListen(listen);
  if (saved) applyListen(saved);
  await syncListening();
}

for (const o of LISTEN_OPTIONS) addOption($('listen-options'), o.label, o.title, { listen: o.id }, () => chooseListen({ mode: o.id }));

micBtn.addEventListener('click', async () => {
  if (micBtn.dataset.busy === 'true') return;
  if (!recording) {
    speaker.stop();
    if (mic.mode === 'listen') mic.stopListening();
    if (!(await mic.startRecording())) return;
    recording = true;
    micBtn.setAttribute('aria-pressed', 'true');
    stage.dataset.listening = 'true';
    return;
  }
  recording = false;
  micBtn.setAttribute('aria-pressed', 'false');
  stage.dataset.listening = 'false';
  const audio = mic.stopRecording(false);
  micBtn.dataset.busy = 'true';
  try {
    const r = await api.transcribe(audio);
    if (r?.error) addMessage('activity', `ℹ️ No pude transcribir: ${escapeHtml(r.error)}`);
    else if (r?.text) voicePrompt(r.text);
    else showToast('No le entendí, Señor.', 2500);
  } finally {
    micBtn.dataset.busy = 'false';
    syncListening();
  }
});

function voicePrompt(text) {
  if (busy) { speaker.say('Estoy ocupado con otro pedido, Señor.'); return; }
  openPanel();
  send({ text }, `🎤 ${text}`);
}

function runCommand(command) {
  switch (command) {
    case 'pause':
      paused = true;
      speaker.stop();
      showToast('⏸ En pausa. Diga «seguí» para continuar.', 4000);
      break;
    case 'resume':
      paused = false;
      showToast('▶ Lo escucho, Señor.', 2500);
      break;
    case 'stop':
      speaker.stop();
      if (busy) api.cancel();
      break;
    case 'confirm':
      if (!pendingApproval) speaker.say('No hay nada que confirmar, Señor.');
      else if (!pendingApproval.voiceOk) speaker.say('Eso necesita un clic suyo, Señor.');
      else pendingApproval.decide(true, true);
      break;
  }
}

let hearing = Promise.resolve();
function onHeard(seg) {
  // De a una frase por vez; mientras Ares habla solo valen las órdenes (no se oye a sí mismo).
  hearing = hearing.then(async () => {
    const followUp = Date.now() < followUpUntil && !speaker.speaking && !paused;
    const r = await api.hear(seg, { followUp });
    if (!r || r.type === 'none') return;
    if (r.type === 'error') { console.warn('escucha:', r.error); return; }
    if (r.type === 'command') {
      if (paused && r.command !== 'resume') return;
      runCommand(r.command);
      return;
    }
    if (paused || speaker.speaking) return;
    if (r.type === 'wake') {
      followUpUntil = Date.now() + 10_000;
      showToast('👂 Lo escucho, Señor.', 3000);
      speaker.say('Diga, Señor.');
      return;
    }
    followUpUntil = 0;
    voicePrompt(r.text);
  }).catch((err) => console.warn('escucha:', err));
}

wardrobeToggle.addEventListener('click', () => {
  wardrobe.hidden = !wardrobe.hidden;
  wardrobeToggle.setAttribute('aria-expanded', String(!wardrobe.hidden));
});

/* ---------- Consumo del plan (2026-11-10) ---------- */
const usagePanel = $('usage');
const usageToggle = $('usage-toggle');
let usageLoading = false;
async function refreshUsage(force = false) {
  if (usageLoading) return;
  usageLoading = true;
  $('usage-refresh').disabled = true;
  try {
    const v = await api.getUsage({ force });
    $('usage-plan').textContent = `${v?.plan ?? 'Plan'} · ${new Date(v?.updatedAt ?? Date.now()).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
    $('usage-body').innerHTML = renderUsagePanel(v); // escapado en usage-panel.js
    for (const f of usagePanel.querySelectorAll('.u-fill')) f.style.width = `${Math.min(100, Math.max(0, Number(f.dataset.w) || 0))}%`;
    const s = v?.windows?.find((w) => w.id === 'five_hour');
    usageToggle.dataset.sev = s?.severity ?? '';
    usageToggle.title = s?.used != null ? `Consumo del plan: sesión ${s.used} % usada, quedan ${s.left} %` : 'Consumo del plan';
  } catch (err) {
    $('usage-body').innerHTML = `<div class="u-note u-err">⚠️ ${escapeHtml(err?.message ?? String(err))}</div>`;
  } finally {
    usageLoading = false;
    $('usage-refresh').disabled = false;
  }
}
usageToggle.addEventListener('click', () => {
  usagePanel.hidden = !usagePanel.hidden;
  usageToggle.setAttribute('aria-expanded', String(!usagePanel.hidden));
  if (!usagePanel.hidden) refreshUsage();
});
$('usage-refresh').addEventListener('click', () => refreshUsage(true));

/* ---------- Mensajes ---------- */
function addMessage(kind, html) {
  const el = document.createElement('div');
  el.className = `msg ${kind}`;
  el.innerHTML = html; // siempre HTML generado por renderMarkdown/escapeHtml
  messages.append(el);
  messages.scrollTop = messages.scrollHeight;
  if (fx.isShown(panel)) fx.enter(el, 'msgIn');
  return el;
}

function showToast(text, ms = 6000) {
  if (fx.isShown(panel)) return;
  clearTimeout(toastTimer);
  toast.textContent = text.length > 160 ? `${text.slice(0, 159)}…` : text;
  fx.show(toast, 'toastIn');
  if (ms) toastTimer = setTimeout(() => fx.hide(toast, 'toastOut'), ms);
}

function setBusy(value) {
  busy = value;
  sendBtn.hidden = value;
  stopBtn.hidden = !value;
  for (const chip of document.querySelectorAll('.chip')) chip.disabled = value;
}

/* ---------- Panel ---------- */
function openPanel() {
  clearTimeout(toastTimer);
  fx.hide(toast, 'toastOut');
  fx.show(panel, 'panelIn');
  input.focus();
}
function closePanel() { fx.hide(panel, 'panelOut'); }
function togglePanel() { fx.isShown(panel) ? closePanel() : openPanel(); }

$('close').addEventListener('click', closePanel);
$('quit').addEventListener('click', () => api.quit());
toast.addEventListener('click', openPanel);

$('new-chat').addEventListener('click', async () => {
  if (busy) return;
  speaker.stop();
  await api.reset();
  messages.replaceChildren();
  lastAresText = '';
  greet();
});

$('folder').addEventListener('click', async () => {
  const cfg = await api.pickFolder();
  if (cfg) showFolder(cfg.cwd);
});

function showFolder(cwd) {
  $('folder-name').textContent = cwd;
  $('folder').title = `Carpeta de proyecto: ${cwd}\n(clic para cambiar)`;
}

/* ---------- Envío ---------- */
async function send(payload, label) {
  if (busy) return;
  speaker.stop(); // un pedido nuevo corta lo que Ares estaba diciendo
  addMessage('user', renderMarkdown(label));
  setBusy(true);
  try {
    await api.send(payload);
  } finally {
    setBusy(false);
  }
}

$('composer').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  send({ text }, text);
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    $('composer').requestSubmit();
  }
});

stopBtn.addEventListener('click', () => { speaker.stop(); api.cancel(); });

for (const action of QUICK_ACTIONS) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'chip';
  chip.textContent = `${action.icon} ${action.label}`;
  chip.title = 'Usa lo escrito en el cuadro como contexto (o el proyecto activo si está vacío)';
  chip.addEventListener('click', () => {
    const text = input.value.trim();
    input.value = '';
    send({ action: action.id, text }, `${action.icon} **${action.label}**${text ? `\n${text}` : ''}`);
  });
  $('actions').append(chip);
}

/* ---------- Aprobaciones ---------- */
function addApproval({ id, title, detail, voiceOk }) {
  const canVoice = voiceOk === true && listen.mode === 'wake';
  const el = addMessage('approval', `
    <div class="a-title">🛡️ Ares pide permiso: ${escapeHtml(title)}</div>
    <pre>${escapeHtml(detail)}</pre>
    <div class="a-buttons">
      <button class="btn yes" type="button">Aprobar</button>
      <button class="btn no" type="button">Rechazar</button>
    </div>
    <div class="a-voice">${voiceOk ? '🎤 También puede decir «Confirmo».' : '🖱️ Esta acción requiere un clic.'}</div>`);
  let decided = false;
  const decide = async (approved, byVoice = false) => {
    if (decided) return;
    const accepted = await api.approve(id, approved, { byVoice });
    if (!accepted) { if (byVoice) speaker.say('Eso necesita un clic suyo, Señor.'); return; }
    decided = true;
    if (pendingApproval?.id === id) pendingApproval = null;
    el.querySelector('.a-buttons').outerHTML =
      `<div class="a-result">${approved ? `✔ Aprobado${byVoice ? ' por voz' : ''}` : '✖ Rechazado'}</div>`;
    el.querySelector('.a-voice')?.remove();
  };
  pendingApproval = { id, voiceOk: voiceOk === true, decide };
  el.querySelector('.yes').addEventListener('click', () => decide(true));
  el.querySelector('.no').addEventListener('click', () => decide(false));
  showToast(`🛡️ Necesito su aprobación, Señor: ${title}`, 0);
  speaker.say(`Necesito su aprobación, Señor: ${title}.${canVoice ? ' Diga confirmo o haga clic.' : ''}`);
}

/* ---------- Errores de terminal (2026-11-15): avisa y ofrece revisarlo ---------- */
function addTermError({ id, notice, command, exitCode, cwd }) {
  const el = addMessage('approval', `<div class="a-title">🧯 ${escapeHtml(notice)}</div>
    <pre>${escapeHtml(command)}${cwd ? `\n📁 ${escapeHtml(cwd)}` : ''}\nCódigo: ${escapeHtml(String(exitCode ?? 'error de PowerShell'))}</pre>
    <div class="a-buttons">
      <button class="btn yes" type="button">Revisar</button>
      <button class="btn no" type="button">Ignorar</button>
    </div>`);
  const done = (text) => { el.querySelector('.a-buttons').outerHTML = `<div class="a-result">${text}</div>`; };
  el.querySelector('.yes').addEventListener('click', async () => {
    if (busy) { showToast('Estoy ocupado con otro pedido, Señor. Pruebe en un momento.', 3000); return; }
    done('🔎 Revisando…');
    openPanel();
    addMessage('user', renderMarkdown(`🧯 Revisar: \`${command}\``));
    setBusy(true);
    try {
      const res = await api.analyzeError(id);
      if (res?.ok === false && res.reason === 'unknown') addMessage('activity', 'ℹ️ Ese error ya no está disponible.');
    } finally { setBusy(false); }
  });
  el.querySelector('.no').addEventListener('click', () => { api.dismissError(id); done('✖ Ignorado'); });
  showToast(`🧯 ${notice}`, 8000);
  speaker.say(notice);
}

/* ---------- Eventos del puente ---------- */
api.onEvent(({ type, payload }) => {
  switch (type) {
    case 'state':
      setState(payload);
      if (payload === 'thinking') showToast('Pensando…', 2500);
      break;
    case 'term-error':
      addTermError(payload);
      break;
    case 'toggle-chat':
      togglePanel();
      break;
    case 'notice':
      addMessage('activity', `ℹ️ ${escapeHtml(payload)}`);
      break;
    case 'activity':
      addMessage('activity', `⚙️ ${escapeHtml(payload.toolName)}${payload.summary ? ` · ${escapeHtml(payload.summary)}` : ''}`);
      break;
    case 'text':
      lastAresText = payload;
      addMessage('ares', renderMarkdown(payload));
      showToast(payload);
      speaker.say(payload); // lo escrito y lo hablado salen del mismo mensaje
      break;
    case 'done':
      if (payload.isError) {
        addMessage('error', renderMarkdown(payload.text || 'La tarea terminó con un error.'));
        showToast('⚠️ Hubo un problema. Abra el chat para ver el detalle.');
        speaker.say('Hubo un problema, Señor. Abra el chat para ver el detalle.');
      } else if (payload.text && payload.text !== lastAresText) {
        addMessage('ares', renderMarkdown(payload.text));
        showToast(payload.text);
        speaker.say(payload.text);
      }
      lastAresText = '';
      pendingApproval = null;
      break;
    case 'spent':
      if (payload.local) {
        addMessage('activity', `🏠 Respondido en local (${escapeHtml(payload.model ?? 'Ollama')}): 0 tokens del plan`);
        break;
      }
      addMessage('activity', `📊 Este pedido: ${formatTokens(payload.total)} tokens (salida ${formatTokens(payload.output)}, caché leída ${formatTokens(payload.cacheRead)})`);
      if (!usagePanel.hidden) refreshUsage(true);
      break;
    case 'limit': {
      const notice = limitNotice(payload);
      if (notice) {
        addMessage('error', `⚠️ ${escapeHtml(notice)}`);
        showToast(notice);
        speaker.say(notice);
      }
      break;
    }
    case 'capability':
      if (payload.outcome === 'blocked') addMessage('activity', `🛡️ Bloqueado por seguridad: ${escapeHtml(payload.tool)}`);
      break;
    case 'approval':
      addApproval(payload);
      break;
    case 'error':
      addMessage('error', `⚠️ ${escapeHtml(payload)}`);
      showToast('⚠️ Error de conexión con Claude Code.');
      break;
  }
});

/* ---------- Arrastrar, clic y click-through ---------- */
// #figure se reemplaza al cambiar de apariencia: los eventos se escuchan en el SVG.
const figure = document.querySelector('.ares');
let drag = null;
let ignoring = null;

function setIgnore(value) {
  if (value === ignoring) return;
  ignoring = value;
  api.setIgnoreMouse(value);
}

document.addEventListener('mousemove', (e) => {
  if (drag) return;
  setIgnore(!e.target.closest('.hit'));
});
document.addEventListener('mouseleave', () => { if (!drag) setIgnore(true); });

figure.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !e.target.closest('#figure')) return;
  figure.setPointerCapture(e.pointerId);
  drag = { x: e.screenX, y: e.screenY, moved: 0 };
  setIgnore(false);
});
figure.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.screenX - drag.x;
  const dy = e.screenY - drag.y;
  if (!dx && !dy) return;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  drag.x = e.screenX;
  drag.y = e.screenY;
  api.moveBy(dx, dy);
});
figure.addEventListener('pointerup', (e) => {
  if (!drag) return;
  figure.releasePointerCapture(e.pointerId);
  const wasClick = drag.moved < 5;
  drag = null;
  if (wasClick) togglePanel();
});

/* ---------- Inicio ---------- */
function greet() {
  addMessage('ares', renderMarkdown(
    'Salve, **Señor**. Soy **Ares**. Escríbame o elija una acción: corrijo, analizo, documento, testeo, desarrollo y automatizo. ' +
    'Leo libremente; para editar archivos o ejecutar comandos le pediré permiso.'));
}

applyAppearance(null); // Hoplita mientras llega la configuración
const cfg = await api.getConfig();
applyAppearance(cfg.appearance);
applyVoice(cfg.voice);
$('voice-engine').textContent = cfg.ttsEngine === 'piper' ? '· Piper (local)' : '· voz de Windows';
wakeAvailable = cfg.wakeAvailable === true;
applyListen(cfg.listen);
applyChatMode(cfg.chatMode);
$('chatmode-hint').textContent = cfg.localModel ? `· local: ${cfg.localModel}` : '';
applyAutostart(cfg.autostart === true);
$('hotkey-hint').textContent = cfg.hotkey?.ok ? '· llamar: Ctrl+0' : '· Ctrl+0 no disponible';
if (cfg.hotkey && !cfg.hotkey.ok) addMessage('activity', 'ℹ️ No pude tomar el atajo Ctrl+0: otra aplicación lo está usando.');
syncListening();
showFolder(cfg.cwd);
greet();
showToast('Salve, Señor. Haga clic en mí para hablar.', 5000);
