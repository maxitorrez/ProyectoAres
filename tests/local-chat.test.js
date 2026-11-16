import { describe, it, expect, vi } from 'vitest';
import { createLocalChat } from '../src/main/local-chat.js';

const reply = (content) => ({ ok: true, status: 200, json: async () => ({ message: { role: 'assistant', content } }) });

function setup(responses, extra = {}) {
  const calls = [];
  const fetchFn = vi.fn(async (url, init) => {
    calls.push({ url, body: init?.body ? JSON.parse(init.body) : undefined, signal: init?.signal });
    const r = responses.shift();
    if (r instanceof Error) throw r;
    return r;
  });
  const chat = createLocalChat({ fetchFn, baseUrl: 'http://127.0.0.1:11434', model: 'gemma4:e2b', persona: 'Sos Ares.', ...extra });
  return { chat, calls, fetchFn };
}

describe('local-chat', () => {
  it('LC-01 llama a /api/chat con modelo, persona, sin streaming ni razonamiento', async () => {
    const { chat, calls } = setup([reply('Salve, Señor.')]);
    const text = await chat.reply('Hola');
    expect(text).toBe('Salve, Señor.');
    const { url, body } = calls[0];
    expect(url).toBe('http://127.0.0.1:11434/api/chat');
    expect(body.model).toBe('gemma4:e2b');
    expect(body.stream).toBe(false);
    expect(body.think).toBe(false);
    expect(body.keep_alive).toBeTruthy();
    expect(body.messages[0]).toEqual({ role: 'system', content: expect.stringContaining('Sos Ares.') });
    expect(body.messages.at(-1)).toEqual({ role: 'user', content: 'Hola' });
  });

  it('LC-02 la persona local le enseña a derivar con [CLAUDE]', async () => {
    const { chat, calls } = setup([reply('ok')]);
    await chat.reply('x');
    expect(calls[0].body.messages[0].content).toContain('[CLAUDE]');
  });

  it('LC-03 recuerda la charla y la recorta a maxTurns', async () => {
    const { chat, calls } = setup([reply('r1'), reply('r2'), reply('r3')], { maxTurns: 2 });
    await chat.reply('a');
    await chat.reply('b');
    await chat.reply('c');
    const msgs = calls[2].body.messages.slice(1);
    expect(msgs).toEqual([
      { role: 'user', content: 'b' }, { role: 'assistant', content: 'r2' },
      { role: 'user', content: 'c' },
    ]);
  });

  it('LC-04 reset borra la charla', async () => {
    const { chat, calls } = setup([reply('r1'), reply('r2')]);
    await chat.reply('a');
    chat.reset();
    await chat.reply('b');
    expect(calls[1].body.messages.slice(1)).toEqual([{ role: 'user', content: 'b' }]);
  });

  it('LC-05 error HTTP o respuesta vacía lanza error y no ensucia la charla', async () => {
    const { chat, calls } = setup([{ ok: false, status: 404, json: async () => ({ error: 'model not found' }) }, reply('  '), reply('bien')]);
    await expect(chat.reply('a')).rejects.toThrow(/404|model not found/);
    await expect(chat.reply('b')).rejects.toThrow(/vac/i);
    await chat.reply('c');
    expect(calls[2].body.messages.slice(1)).toEqual([{ role: 'user', content: 'c' }]);
  });

  it('LC-06 Ollama apagado: el error dice que no responde', async () => {
    const { chat } = setup([new TypeError('fetch failed')]);
    await expect(chat.reply('a')).rejects.toThrow(/Ollama/);
  });

  it('LC-07 respeta la señal de cancelación externa', async () => {
    const { chat, calls } = setup([reply('x')]);
    const ac = new AbortController();
    await chat.reply('a', { signal: ac.signal });
    expect(calls[0].signal).toBeDefined();
    ac.abort();
    expect(calls[0].signal.aborted).toBe(true);
  });

  it('LC-08 una escalada [CLAUDE] no queda en la charla', async () => {
    const { chat, calls } = setup([reply('[CLAUDE]'), reply('ok')]);
    expect(await chat.reply('abrí la carpeta')).toBe('[CLAUDE]');
    await chat.reply('hola');
    expect(calls[1].body.messages.slice(1)).toEqual([{ role: 'user', content: 'hola' }]);
  });

  it('LC-10 remember suma un turno de Claude (recortado a 300) a la charla local (etapa 3)', async () => {
    const { chat, calls } = setup([reply('Te dije que el build pasó.')]);
    chat.remember('¿pasó el build?', `Sí, el build pasó. ${'x'.repeat(500)}`);
    await chat.reply('¿qué me dijiste recién?');
    const msgs = calls[0].body.messages.slice(1);
    expect(msgs[0]).toEqual({ role: 'user', content: '¿pasó el build?' });
    expect(msgs[1].role).toBe('assistant');
    expect(msgs[1].content.startsWith('Sí, el build pasó.')).toBe(true);
    expect(msgs[1].content.length).toBeLessThanOrEqual(300);
    expect(msgs[2]).toEqual({ role: 'user', content: '¿qué me dijiste recién?' });
  });

  it('LC-09 warm precarga el modelo sin mensajes y no falla si Ollama no está', async () => {
    const { chat, calls } = setup([reply(''), new TypeError('fetch failed')]);
    await chat.warm();
    expect(calls[0].body.messages).toEqual([]);
    await expect(chat.warm()).resolves.toBe(false);
  });
});
