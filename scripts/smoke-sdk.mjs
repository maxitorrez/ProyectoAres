// Prueba de humo: conexión real con Claude Code mediante el Agent SDK.
import { query } from '@anthropic-ai/claude-agent-sdk';
import { createAgentBridge } from '../src/main/agent-bridge.js';

const t0 = Date.now();
const log = [];
const bridge = createAgentBridge({
  queryFn: query,
  getCwd: () => process.cwd(),
  emit: (type, payload) => log.push([((Date.now() - t0) / 1000).toFixed(1) + 's', type, typeof payload === 'string' ? payload.slice(0, 300) : JSON.stringify(payload).slice(0, 300)]),
});
const r = await bridge.send(process.argv[2] ?? 'Presentate en una sola frase corta.');
for (const l of log) console.log(l.join(' | '));
console.log('resultado:', JSON.stringify(r), 'sesión:', bridge.sessionId, 'tiempo:', ((Date.now() - t0) / 1000).toFixed(1) + 's');
