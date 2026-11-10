// Prueba real: el protocolo de Task Observer corre dentro de Ares sin pedir aprobación.
// Todo lo que pida permiso se rechaza automáticamente y su comando completo se guarda
// en %TEMP%/to-blocked.txt para analizarlo.
import { appendFileSync, writeFileSync } from 'node:fs';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { homedir } from 'node:os';
import { createAgentBridge, buildPersona } from '../src/main/agent-bridge.js';
import { findTaskObserverDir } from '../src/core/plugin-locator.js';

const VAULT = 'C:/Users/maxit/OneDrive/Escritorio/IA Ares';
const TMP = process.env.TEMP;
const events = [];

const queryFn = (params) => {
  const orig = params.options.canUseTool;
  params.options.canUseTool = async (tool, input, opts) => {
    const res = await orig(tool, input, opts);
    if (res.behavior === 'deny') appendFileSync(`${TMP}/to-blocked.txt`, `${tool}: ${input.command ?? input.file_path ?? JSON.stringify(input)}\n=====\n`);
    return res;
  };
  return query(params);
};

const bridge = createAgentBridge({
  queryFn,
  getCwd: () => VAULT,
  trustedWorkspace: VAULT,
  persona: buildPersona(findTaskObserverDir(homedir())),
  emit: (type, payload) => {
    events.push({ type, payload });
    if (type === 'approval') setTimeout(() => bridge.resolveApproval(payload.id, false), 200);
  },
});

const t0 = Date.now();
const r = await bridge.send('Invocá la skill task-observer y ejecutá su Session Start Protocol completo ahora. Al final respondé en una línea qué pasos corriste.');
const of = (k) => events.filter((e) => e.type === k).map((e) => e.payload);
writeFileSync(`${TMP}/to-events.json`, JSON.stringify(events, null, 1));
console.log('resultado:', JSON.stringify(r), `${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log('herramientas:', of('activity').map((a) => a.toolName).join(', '));
console.log('aprobaciones pedidas:', of('approval').length);
