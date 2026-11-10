// Extrae el texto visible de un mensaje del Claude Agent SDK.

export function extractText(msg) {
  if (!msg || typeof msg !== 'object') return '';

  if (msg.type === 'assistant') {
    const content = msg.message?.content;
    if (!Array.isArray(content)) return '';
    return content
      .filter((b) => b?.type === 'text' && typeof b.text === 'string' && b.text.trim())
      .map((b) => b.text)
      .join('\n');
  }

  if (msg.type === 'result') {
    if (msg.subtype === 'success' && typeof msg.result === 'string') return msg.result;
    return Array.isArray(msg.errors) ? msg.errors.join('\n') : '';
  }

  return '';
}
