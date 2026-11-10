// Cola de voz: reproduce frases en orden, prepara la siguiente mientras suena la
// actual y se puede cortar en cualquier momento. synthesize/play se inyectan.

export function createSpeechQueue({ synthesize, play, stopAudio, onError, onSpeaking }) {
  let queue = []; // [{ text, audio?: Promise }]
  let generation = 0;
  let running = false;
  let speaking = false;

  const setSpeaking = (value) => {
    if (value === speaking) return;
    speaking = value;
    onSpeaking?.(value);
  };

  const prepare = (item) => {
    if (!item || item.audio) return;
    const gen = generation;
    item.audio = Promise.resolve()
      .then(() => synthesize(item.text))
      .catch((err) => {
        if (gen === generation) onError?.(err);
        return null;
      });
  };

  async function pump() {
    if (running) return;
    running = true;
    const gen = generation;
    setSpeaking(true);
    while (queue.length && gen === generation) {
      prepare(queue[0]);
      const audio = await queue[0].audio;
      if (gen !== generation) return;
      queue.shift();
      prepare(queue[0]); // la siguiente se sintetiza mientras suena esta
      if (audio == null) continue;
      try {
        await play(audio);
      } catch (err) {
        if (gen === generation) onError?.(err);
      }
    }
    if (gen !== generation) return;
    running = false;
    setSpeaking(false);
  }

  function enqueue(text) {
    if (typeof text !== 'string' || !text.trim()) return;
    queue.push({ text });
    if (running) prepare(queue[0]);
    else pump();
  }

  function stop() {
    generation += 1;
    queue = [];
    running = false;
    stopAudio?.();
    setSpeaking(false);
  }

  return {
    enqueue,
    stop,
    get speaking() { return speaking; },
  };
}
