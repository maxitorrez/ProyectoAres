// Traduce mensajes del Claude Agent SDK al estado animado de Ares.

export const STATES = Object.freeze({
  IDLE: 'idle',
  THINKING: 'thinking',
  WORKING: 'working',
  TALKING: 'talking',
  WAITING: 'waiting',
  SUCCESS: 'success',
  ERROR: 'error',
});

export function stateForMessage(msg, current) {
  if (!msg || typeof msg !== 'object') return current;

  switch (msg.type) {
    case 'system':
      return msg.subtype === 'init' ? STATES.THINKING : current;

    case 'assistant': {
      const content = msg.message?.content;
      if (!Array.isArray(content) || content.length === 0) return current;
      if (content.some((b) => b?.type === 'tool_use')) return STATES.WORKING;
      if (content.some((b) => b?.type === 'text' && b.text?.trim())) return STATES.TALKING;
      if (content.some((b) => b?.type === 'thinking')) return STATES.THINKING;
      return current;
    }

    case 'result':
      return msg.is_error || msg.subtype !== 'success' ? STATES.ERROR : STATES.SUCCESS;

    default:
      return current;
  }
}
