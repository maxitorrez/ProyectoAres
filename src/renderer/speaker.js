// Voz de Ares en el renderer: Piper (vía IPC) o, sin Piper, la voz de Windows.
import { createSpeechQueue } from '../core/speech-queue.js';
import { toSpeech, splitSentences } from '../core/speech-text.js';
import { rateById } from '../core/voice-config.js';

export function createSpeaker({ api, getVoice, onSpeaking, onError }) {
  let ctx;
  let source;
  let gain;

  async function playWav(bytes) {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') await ctx.resume();
    const buffer = await ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    source = ctx.createBufferSource();
    gain = ctx.createGain();
    gain.gain.value = getVoice().volume;
    source.buffer = buffer;
    source.connect(gain).connect(ctx.destination);
    return new Promise((resolve) => {
      source.onended = resolve;
      source.start();
    });
  }

  function playWindows(text) {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const voice = speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith('es'));
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? 'es-MX';
      u.rate = rateById(getVoice().rate).webRate;
      u.volume = getVoice().volume;
      u.onend = resolve;
      u.onerror = resolve;
      speechSynthesis.speak(u);
    });
  }

  const queue = createSpeechQueue({
    synthesize: async (text) => {
      const r = await api.speak(text);
      if (r?.fallback) return { windows: text };
      if (r?.error) throw new Error(r.error);
      return r?.audio ? { wav: r.audio } : null;
    },
    play: (audio) => (audio.windows ? playWindows(audio.windows) : playWav(audio.wav)),
    stopAudio: () => {
      try { source?.stop(); } catch { /* ya terminó */ }
      speechSynthesis.cancel();
      api.speakStop();
    },
    onSpeaking,
    onError,
  });

  return {
    /** Lee en voz alta una respuesta (markdown), frase por frase. */
    say(markdown) {
      if (!getVoice().enabled) return;
      for (const sentence of splitSentences(toSpeech(markdown))) queue.enqueue(sentence);
    },
    stop: () => queue.stop(),
    setVolume(volume) { if (gain) gain.gain.value = volume; },
    get speaking() { return queue.speaking; },
  };
}
