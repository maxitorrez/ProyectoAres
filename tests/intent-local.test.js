import { describe, it, expect, vi } from 'vitest';
import { createIntentClassifier, INTENT_SCHEMA } from '../src/main/intent-local.js';
import { MODEL_INTENTS } from '../src/core/task-router.js';

// Cliente de clasificación con Ollama: JSON fijo, temperatura 0, sin pensar; Ollama simulado.
const reply = (content, ok = true, status = 200) => vi.fn(async () => ({ ok, status, json: async () => ({ message: { content } }) }));

describe('intent-local (Ollama con JSON fijo)', () => {
  it('IL-01 manda el esquema, temperatura 0, think:false y la frase como mensaje de usuario', async () => {
    const fetchFn = reply('{"intent":"musica","params":{"consulta":"Queen"}}');
    const c = createIntentClassifier({ fetchFn, model: 'gemma4:e2b', apps: ['calculadora'] });
    expect(await c.classify('poneme Queen')).toEqual({ intent: 'musica', params: { consulta: 'Queen' } });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:11434/api/chat');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ model: 'gemma4:e2b', stream: false, think: false, options: { temperature: 0 } });
    expect(body.format).toEqual(INTENT_SCHEMA);
    expect(body.messages.at(-1)).toEqual({ role: 'user', content: 'poneme Queen' });
    expect(body.messages[0].content).toContain('calculadora');
  });

  it('IL-02 el esquema enumera exactamente las intenciones que el router acepta', () => {
    expect(INTENT_SCHEMA.properties.intent.enum).toEqual([...MODEL_INTENTS]);
  });

  it('IL-03 incluye ejemplos (few-shot) de cada familia: acción, charla, claude y aclarar', async () => {
    const fetchFn = reply('{"intent":"charla","params":{}}');
    await createIntentClassifier({ fetchFn, model: 'm' }).classify('hola');
    const msgs = JSON.parse(fetchFn.mock.calls[0][1].body).messages;
    const answers = msgs.filter((m) => m.role === 'assistant').map((m) => JSON.parse(m.content).intent);
    for (const i of ['charla', 'claude', 'aclarar', 'musica', 'borrar']) expect(answers, i).toContain(i);
  });

  it('IL-04 JSON roto, HTTP de error o Ollama caído → lanza (el router decide Claude)', async () => {
    await expect(createIntentClassifier({ fetchFn: reply('no json'), model: 'm' }).classify('x')).rejects.toThrow();
    await expect(createIntentClassifier({ fetchFn: reply('{}', false, 500), model: 'm' }).classify('x')).rejects.toThrow(/500/);
    await expect(createIntentClassifier({ fetchFn: vi.fn(async () => { throw new Error('ECONNREFUSED'); }), model: 'm' }).classify('x')).rejects.toThrow(/Ollama/);
  });

  it('IL-05 tiempo máximo: aborta y lanza', async () => {
    const fetchFn = vi.fn((_u, { signal }) => new Promise((_r, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))));
    await expect(createIntentClassifier({ fetchFn, model: 'm', timeoutMs: 20 }).classify('x')).rejects.toThrow(/tiempo/i);
  });

  it('IL-06 frases largas se recortan antes de mandarlas', async () => {
    const fetchFn = reply('{"intent":"claude","params":{}}');
    await createIntentClassifier({ fetchFn, model: 'm' }).classify('x'.repeat(5000));
    expect(JSON.parse(fetchFn.mock.calls[0][1].body).messages.at(-1).content.length).toBe(400);
  });
});
