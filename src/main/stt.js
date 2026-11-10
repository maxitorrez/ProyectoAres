// Reconocimiento de voz local con Whisper (transformers.js, gratuito, sin conexión
// una vez descargado el modelo). El pipeline se inyecta para poder probarlo.

const RATE = 16000;

export function createStt({ loadPipeline, maxSeconds = 30, minSeconds = 0.3 }) {
  let pipe = null;
  let loading = null;
  let chain = Promise.resolve();

  async function load() {
    if (pipe) return pipe;
    loading ??= Promise.resolve()
      .then(() => loadPipeline())
      .then((p) => { pipe = p; return p; })
      .finally(() => { loading = null; });
    return loading;
  }

  async function run(audio) {
    const p = await load();
    const clipped = audio.length > maxSeconds * RATE ? audio.subarray(0, maxSeconds * RATE) : audio;
    const r = await p(clipped, { language: 'spanish', task: 'transcribe', chunk_length_s: 30 });
    const out = Array.isArray(r) ? r.map((x) => x?.text ?? '').join(' ') : r?.text;
    return typeof out === 'string' ? out.replace(/\s+/g, ' ').trim() : '';
  }

  function transcribe(audio) {
    if (!(audio instanceof Float32Array)) return Promise.reject(new Error('Se esperaba audio (Float32Array a 16 kHz).'));
    if (audio.length < minSeconds * RATE) return Promise.resolve('');
    const job = chain.then(() => run(audio));
    chain = job.catch(() => {}); // un error no traba la cola
    return job;
  }

  return {
    transcribe,
    warmup: () => load().then(() => true),
    get ready() { return Boolean(pipe); },
  };
}
