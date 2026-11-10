import { describe, it, expect } from 'vitest';
import { QUICK_ACTIONS, buildPrompt } from '../src/core/quick-actions.js';

describe('acciones rápidas (CA4)', () => {
  it('QA-01 están las 8 funciones pedidas', () => {
    expect(QUICK_ACTIONS.map((a) => a.id)).toEqual(
      ['fix', 'analyze', 'recommend', 'document', 'test', 'develop', 'automate', 'idea'],
    );
    for (const a of QUICK_ACTIONS) {
      expect(a.label).toBeTruthy();
      expect(a.icon).toBeTruthy();
    }
  });

  it('QA-02 el prompt incluye el texto del usuario', () => {
    const p = buildPrompt('fix', 'TypeError: x is undefined en app.js:12');
    expect(p).toContain('TypeError: x is undefined en app.js:12');
  });

  it('QA-03 cada acción produce un prompt distinto', () => {
    const prompts = QUICK_ACTIONS.map((a) => buildPrompt(a.id, 'contexto'));
    expect(new Set(prompts).size).toBe(QUICK_ACTIONS.length);
  });

  it('QA-04 testear y desarrollar invocan la skill de TDD', () => {
    expect(buildPrompt('test', 'x')).toContain('tdd-testing-validation');
    expect(buildPrompt('develop', 'x')).toContain('tdd-testing-validation');
  });

  it('QA-05 documentar invoca la skill de documentación', () => {
    expect(buildPrompt('document', 'x')).toContain('documentacion-funcional-apis-flujos');
  });

  it('QA-06 sin texto del usuario usa el proyecto activo como contexto', () => {
    const p = buildPrompt('analyze', '   ');
    expect(p).toMatch(/proyecto/i);
    expect(p.trim().length).toBeGreaterThan(20);
  });

  it('QA-07 acción desconocida lanza error', () => {
    expect(() => buildPrompt('borrar-todo', 'x')).toThrow(/desconocida/i);
  });
});
