// Política "pide aprobación": lectura libre, todo lo demás requiere confirmación.
import { isTaskObserverCommand, isTaskObserverWrite } from './task-observer-policy.js';
import { capabilityKind, capabilityLevel, MCP_PREFIX } from './capabilities.js';
import { describeAction } from './actions.js';

const READ_ONLY_TOOLS = new Set([
  'Read', 'Glob', 'Grep', 'LS', 'WebSearch', 'WebFetch', 'TodoWrite', 'Skill', 'ToolSearch',
]);

// Herramientas MCP conocidas que solo consultan (lista explícita: fail-safe).
const READ_ONLY_MCP = [
  /^mcp__plugin_claude-mem_mcp-search__(search|smart_search|dumb_search|timeline|get_observations|get_tool_uses|smart_outline|smart_unfold|list_corpora|query_corpus|session_start_context|work_state_read)$/,
  /^mcp__headroom__headroom_(retrieve|stats)$/,
];

export function requiresApproval(toolName, input, ctx = {}) {
  if (!toolName || typeof toolName !== 'string') return true;
  if (READ_ONLY_TOOLS.has(toolName)) return false;
  if (READ_ONLY_MCP.some((re) => re.test(toolName))) return false;
  if (capabilityKind(toolName) === 'query') return false; // capacidades propias de Ares que solo consultan
  if (toolName.startsWith(MCP_PREFIX) && capabilityLevel(toolName) === 'free') return false; // decisión 2026-11-15
  // Task Observer dentro de Ares (opción 1): solo lo verificado pieza por pieza.
  if (toolName === 'Bash' && isTaskObserverCommand(input?.command, ctx)) return false;
  if ((toolName === 'Write' || toolName === 'Edit') && isTaskObserverWrite(input?.file_path, ctx)) return false;
  return true;
}

const MAX_DETAIL = 600;
const clip = (s) => (s.length > MAX_DETAIL ? `${s.slice(0, MAX_DETAIL - 1)}…` : s);

const SUMMARY_KEYS = ['file_path', 'notebook_path', 'pattern', 'command', 'query', 'url', 'path', 'skill', 'description'];

export function summarizeToolInput(toolName, input) {
  const i = input && typeof input === 'object' ? input : {};
  const key = SUMMARY_KEYS.find((k) => typeof i[k] === 'string' && i[k].trim());
  if (!key) return '';
  const s = i[key].replace(/\s+/g, ' ').trim();
  return s.length > 80 ? `${s.slice(0, 79)}…` : s;
}

export function describeToolRequest(toolName, input) {
  const i = input && typeof input === 'object' ? input : {};
  switch (toolName) {
    case 'Bash':
    case 'PowerShell':
      return { title: 'Ejecutar comando', detail: clip(`${i.command ?? ''}${i.description ? `\n— ${i.description}` : ''}`) };
    case 'Edit':
    case 'MultiEdit':
      return { title: 'Editar archivo', detail: clip(String(i.file_path ?? '')) };
    case 'Write':
      return { title: 'Escribir archivo', detail: clip(String(i.file_path ?? '')) };
    case 'NotebookEdit':
      return { title: 'Editar notebook', detail: clip(String(i.notebook_path ?? '')) };
    case 'mcp__ares__abrir_app':
      return { title: 'Abrir aplicación', detail: clip(String(i.nombre ?? '')) };
    case 'mcp__ares__abrir_ruta':
      return { title: 'Abrir carpeta o documento', detail: clip(String(i.ruta ?? '')) };
    case 'mcp__ares__ejecutar_script': {
      const args = Array.isArray(i.argumentos) ? i.argumentos.map((a) => (/\s/.test(String(a)) ? `"${a}"` : String(a))) : [];
      return { title: 'Ejecutar script', detail: clip([String(i.nombre ?? ''), ...args].join(' ')) };
    }
    default: {
      if (toolName.startsWith(MCP_PREFIX) && capabilityLevel(toolName)) {
        const d = describeAction(toolName.slice(MCP_PREFIX.length), i);
        return { title: d.title, detail: clip(d.detail) };
      }
      return { title: `Usar ${toolName}`, detail: clip(JSON.stringify(i, null, 2)) };
    }
  }
}
