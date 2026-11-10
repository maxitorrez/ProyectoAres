// Acciones rápidas de Ares: cada una arma un prompt específico para Claude Code.

export const QUICK_ACTIONS = Object.freeze([
  { id: 'fix', label: 'Corregir', icon: '🛠️' },
  { id: 'analyze', label: 'Analizar', icon: '🔍' },
  { id: 'recommend', label: 'Recomendar', icon: '💡' },
  { id: 'document', label: 'Documentar', icon: '📜' },
  { id: 'test', label: 'Testear', icon: '🧪' },
  { id: 'develop', label: 'Desarrollar', icon: '⚔️' },
  { id: 'automate', label: 'Automatizar', icon: '⚙️' },
  { id: 'idea', label: 'Idea nueva', icon: '🔥' },
]);

const INSTRUCTIONS = {
  fix: 'Corregí el siguiente problema. Encontrá la causa raíz antes de cambiar código, aplicá la corrección mínima y verificá que funcione ejecutando las pruebas relacionadas.',
  analyze: 'Analizá lo siguiente: estructura, calidad, riesgos y posibles errores. Entregá hallazgos concretos con archivo y línea cuando corresponda.',
  recommend: 'Recomendá mejoras concretas y priorizadas para lo siguiente. Para automatizaciones de Claude Code podés apoyarte en la skill claude-code-setup.',
  document: 'Documentá lo siguiente usando la skill documentacion-funcional-apis-flujos. No inventes datos: marcá lo pendiente.',
  test: 'Diseñá y ejecutá pruebas para lo siguiente usando la skill tdd-testing-validation. Informá qué se verificó y qué queda pendiente.',
  develop: 'Desarrollá lo siguiente aplicando la skill tdd-testing-validation (Red → Green → Refactor).',
  automate: 'Proponé y, con aprobación, implementá una automatización para lo siguiente (scripts, hooks, skills o tareas programadas).',
  idea: 'Ayudame a explorar esta idea nueva: evaluá viabilidad, proponé enfoques alternativos con pros y contras, y un primer paso concreto.',
};

export function buildPrompt(actionId, userText) {
  const instruction = INSTRUCTIONS[actionId];
  if (!instruction) throw new Error(`Acción desconocida: ${actionId}`);
  const context = (userText ?? '').trim() || 'el proyecto activo (la carpeta de trabajo actual)';
  return `${instruction}\n\nContexto:\n${context}`;
}
