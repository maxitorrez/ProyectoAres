import { describe, it, expect } from 'vitest';
import {
  CHAT_MODES, DEFAULT_CHAT_MODE, normalizeChatMode, routeFor, isEscalation, ESCALATE_TOKEN,
} from '../src/core/chat-route.js';

describe('chat-route', () => {
  it('CR-01 tres modos y "auto" por defecto', () => {
    expect(CHAT_MODES.map((m) => m.id)).toEqual(['auto', 'local', 'claude']);
    expect(DEFAULT_CHAT_MODE).toBe('auto');
  });

  it('CR-02 normalizeChatMode acepta los ids válidos y si no conserva el anterior', () => {
    expect(normalizeChatMode('local')).toBe('local');
    expect(normalizeChatMode('claude', 'auto')).toBe('claude');
    expect(normalizeChatMode('jarvis', 'local')).toBe('local');
    expect(normalizeChatMode(undefined)).toBe('auto');
    expect(normalizeChatMode(42, 'nada')).toBe('auto');
  });

  it('CR-03 auto: charla corta va a local', () => {
    for (const t of ['Hola Ares', '¿Cómo estás?', 'Gracias, Señor de la guerra', 'Contame un chiste', 'buenas noches']) {
      expect(routeFor(t, 'auto')).toBe('local');
    }
  });

  it('CR-04 auto: pedidos de trabajo van a Claude', () => {
    for (const t of [
      'Abrí la carpeta de proyectos', 'Corregí el error de main.js', 'Ejecutá las pruebas',
      'Creá un archivo nuevo', 'revisá el código', 'busca en el vault la nota de StorScrap',
      'instalá vitest', 'qué dice C:\\Users\\maxit\\notas.txt', 'mirá https://ejemplo.com',
      'hacé un commit', 'npm test', 'analizá este proyecto', 'documentá la API',
    ]) {
      expect(routeFor(t, 'auto'), t).toBe('claude');
    }
  });

  it('CR-05 auto: lo largo o con código va a Claude', () => {
    expect(routeFor('hola '.repeat(60), 'auto')).toBe('claude');
    expect(routeFor('```js\nx()\n```', 'auto')).toBe('claude');
  });

  it('CR-06 acciones rápidas siempre a Claude, aun en modo local', () => {
    expect(routeFor('Hola', 'local', { action: 'review' })).toBe('claude');
    expect(routeFor('Hola', 'auto', { action: 'review' })).toBe('claude');
  });

  it('CR-07 modos forzados', () => {
    expect(routeFor('Corregí el error de main.js', 'local')).toBe('local');
    expect(routeFor('Hola', 'claude')).toBe('claude');
    expect(routeFor('Hola', 'desconocido')).toBe('local'); // cae en auto
  });

  it('CR-08 texto vacío o no texto va a Claude (no adivinar)', () => {
    expect(routeFor('', 'auto')).toBe('claude');
    expect(routeFor(null, 'auto')).toBe('claude');
  });

  it('CR-09 isEscalation detecta la marca del modelo local', () => {
    expect(ESCALATE_TOKEN).toBe('[CLAUDE]');
    expect(isEscalation('[CLAUDE]')).toBe(true);
    expect(isEscalation('  [claude] \n')).toBe(true);
    expect(isEscalation('Esto lo derivo. [CLAUDE]')).toBe(true);
    expect(isEscalation('Hola, Señor')).toBe(false);
    expect(isEscalation(undefined)).toBe(false);
  });

  it('CR-10 hora, fecha y clima van a Claude (el modelo local no los sabe; medido 2026-11-10)', () => {
    for (const t of ['¿Qué hora es?', '¿Qué fecha es hoy?', '¿Qué tiempo hace hoy?', '¿Va a llover?', 'clima en Rosario']) {
      expect(routeFor(t, 'auto'), t).toBe('claude');
    }
  });

  it('CR-11 una negativa por falta de acceso cuenta como derivación', () => {
    for (const t of [
      'No tengo acceso a la hora en tiempo real, Señor.',
      'Señor, no puedo acceder a su sistema.',
      'No tengo forma de saberlo desde aquí.',
      'No dispongo de información en tiempo real.',
    ]) expect(isEscalation(t), t).toBe(true);
    expect(isEscalation('Tengo acceso a mi memoria de Esparta, Señor.')).toBe(false);
  });
});
