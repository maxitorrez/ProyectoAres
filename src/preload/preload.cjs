// API mínima y segura para el renderer (contextIsolation + sandbox).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ares', {
  send: (payload) => ipcRenderer.invoke('ares:send', payload),
  cancel: () => ipcRenderer.invoke('ares:cancel'),
  approve: (id, approved, opts) => ipcRenderer.invoke('ares:approve', { id, approved, byVoice: opts?.byVoice === true }),
  setListen: (listen) => ipcRenderer.invoke('ares:set-listen', {
    mode: String(listen?.mode ?? ''),
    wakeWords: Array.isArray(listen?.wakeWords) ? listen.wakeWords.map(String).slice(0, 5) : undefined,
  }),
  // Audio a 16 kHz; se copia a un Float32Array nuevo (máx. 30 s).
  hear: (audio, opts) => ipcRenderer.invoke('ares:hear', new Float32Array(audio).slice(0, 16000 * 30), { followUp: opts?.followUp === true }),
  transcribe: (audio) => ipcRenderer.invoke('ares:transcribe', new Float32Array(audio).slice(0, 16000 * 30)),
  reset: () => ipcRenderer.invoke('ares:reset'),
  getUsage: (opts) => ipcRenderer.invoke('ares:get-usage', { force: opts?.force === true }),
  getConfig: () => ipcRenderer.invoke('ares:get-config'),
  pickFolder: () => ipcRenderer.invoke('ares:pick-folder'),
  setAppearance: (appearance) => ipcRenderer.invoke('ares:set-appearance', {
    skin: String(appearance?.skin ?? ''), pixel: String(appearance?.pixel ?? ''),
  }),
  setVoice: (voice) => ipcRenderer.invoke('ares:set-voice', {
    enabled: typeof voice?.enabled === 'boolean' ? voice.enabled : undefined,
    rate: String(voice?.rate ?? ''),
    volume: Number(voice?.volume),
    timbre: String(voice?.timbre ?? ''),
  }),
  analyzeError: (id) => ipcRenderer.invoke('ares:analyze-error', String(id ?? '')),
  dismissError: (id) => ipcRenderer.invoke('ares:dismiss-error', String(id ?? '')),
  setAutostart: (enabled) => ipcRenderer.invoke('ares:set-autostart', enabled === true),
  setChatMode: (mode) => ipcRenderer.invoke('ares:set-chat-mode', String(mode ?? '')),
  speak: (text) => ipcRenderer.invoke('ares:speak', String(text ?? '').slice(0, 1000)),
  speakStop: () => ipcRenderer.invoke('ares:speak-stop'),
  quit: () => ipcRenderer.invoke('ares:quit'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('ares:ignore-mouse', Boolean(ignore)),
  moveBy: (dx, dy) => ipcRenderer.send('ares:move-by', { dx: Number(dx) || 0, dy: Number(dy) || 0 }),
  onEvent: (callback) => {
    const listener = (_e, event) => callback(event);
    ipcRenderer.on('ares:event', listener);
    return () => ipcRenderer.removeListener('ares:event', listener);
  },
});
