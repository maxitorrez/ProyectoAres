import { describe, it, expect } from 'vitest';
import { requiresApproval, describeToolRequest, summarizeToolInput } from '../src/core/permission-policy.js';

describe('requiresApproval (CA5, R1, R2)', () => {
  it('PP-01 herramientas de lectura no requieren aprobación', () => {
    for (const t of ['Read', 'Glob', 'Grep', 'LS', 'WebSearch', 'WebFetch', 'TodoWrite', 'Skill', 'ToolSearch']) {
      expect(requiresApproval(t), t).toBe(false);
    }
  });

  it('PP-02 escritura y ejecución requieren aprobación', () => {
    for (const t of ['Edit', 'Write', 'Bash', 'NotebookEdit', 'PowerShell', 'MultiEdit']) {
      expect(requiresApproval(t), t).toBe(true);
    }
  });

  it('PP-03 MCP de solo búsqueda permitido; MCP desconocido requiere aprobación', () => {
    expect(requiresApproval('mcp__plugin_claude-mem_mcp-search__search')).toBe(false);
    expect(requiresApproval('mcp__headroom__headroom_retrieve')).toBe(false);
    expect(requiresApproval('mcp__obsidian__vault_write')).toBe(true);
    expect(requiresApproval('mcp__plugin_claude-mem_mcp-search__save_memory')).toBe(true);
  });

  it('PP-05 Task Observer: auto-aprobado solo con workspace configurado', () => {
    const ws = 'P:/Desarrollos';
    const cmd = `bash "C:/Users/maxit/.claude/plugins/cache/one-skill-to-rule-them-all/task-observer/3.9.0/scripts/skill-load.sh" "${ws}" x`;
    expect(requiresApproval('Bash', { command: cmd }, { workspace: ws })).toBe(false);
    expect(requiresApproval('Bash', { command: cmd })).toBe(true);
    expect(requiresApproval('Bash', { command: 'npm test' }, { workspace: ws })).toBe(true);
    expect(requiresApproval('Write', { file_path: `${ws}/skill-observations/observation-log/0002-a.md` }, { workspace: ws })).toBe(false);
    expect(requiresApproval('Write', { file_path: `${ws}/otro.md` }, { workspace: ws })).toBe(true);
  });

  // Cambio de requisito (decisión del Señor 2026-11-15, permisos escalonados): abrir apps, rutas,
  // sitios, búsquedas y música ya no piden aprobación; antes abrir_app y abrir_ruta sí la pedían.
  it('PP-06 capacidades de Ares: nivel "free" libre; "confirm", "click" y desconocidas piden aprobación', () => {
    for (const n of ['listar_apps', 'listar_scripts', 'info_sistema', 'abrir_app', 'abrir_ruta', 'abrir_web', 'buscar_web', 'musica', 'buscar_archivo']) {
      expect(requiresApproval(`mcp__ares__${n}`), n).toBe(false);
    }
    for (const n of ['crear_carpeta', 'copiar', 'mover', 'borrar', 'cerrar_app', 'ejecutar_script', 'inventada']) {
      expect(requiresApproval(`mcp__ares__${n}`), n).toBe(true);
    }
  });

  it('PP-06b describeToolRequest de las acciones nuevas usa el texto del catálogo', () => {
    expect(describeToolRequest('mcp__ares__borrar', { ruta: 'C:\\a\\x' })).toEqual({ title: 'Mandar a la papelera', detail: 'C:\\a\\x' });
    expect(describeToolRequest('mcp__ares__mover', { origen: 'C:\\a', destino: 'P:\\b' })).toEqual({ title: 'Mover', detail: 'C:\\a\n→ P:\\b' });
  });

  it('PP-04 nombre vacío o desconocido requiere aprobación (fail-safe)', () => {
    expect(requiresApproval('')).toBe(true);
    expect(requiresApproval(undefined)).toBe(true);
    expect(requiresApproval('HerramientaNueva')).toBe(true);
  });
});

describe('summarizeToolInput', () => {
  it('PS-01 elige el campo más representativo y lo recorta', () => {
    expect(summarizeToolInput('Read', { file_path: 'C:/a.js' })).toBe('C:/a.js');
    expect(summarizeToolInput('Grep', { pattern: 'TODO', path: 'src' })).toBe('TODO');
    expect(summarizeToolInput('Bash', { command: 'npm test' })).toBe('npm test');
    expect(summarizeToolInput('WebSearch', { query: 'electron' })).toBe('electron');
    expect(summarizeToolInput('X', {})).toBe('');
    expect(summarizeToolInput('Bash', { command: 'a'.repeat(300) }).length).toBeLessThanOrEqual(80);
  });
});

describe('describeToolRequest', () => {
  it('PD-01 Bash muestra el comando', () => {
    const d = describeToolRequest('Bash', { command: 'npm test', description: 'Correr pruebas' });
    expect(d.title).toMatch(/comando/i);
    expect(d.detail).toContain('npm test');
  });

  it('PD-02 Edit y Write muestran el archivo', () => {
    expect(describeToolRequest('Edit', { file_path: 'C:/p/a.js', old_string: 'a', new_string: 'b' }).detail).toContain('C:/p/a.js');
    expect(describeToolRequest('Write', { file_path: 'C:/p/b.md', content: 'x' }).title).toMatch(/archivo/i);
  });

  it('PD-03 otras herramientas muestran JSON truncado', () => {
    const d = describeToolRequest('mcp__x__y', { big: 'z'.repeat(2000) });
    expect(d.title).toContain('mcp__x__y');
    expect(d.detail.length).toBeLessThanOrEqual(600);
  });

  it('PD-04 tolera input ausente', () => {
    expect(() => describeToolRequest('Bash', undefined)).not.toThrow();
  });

  it('PD-05 capacidades de Ares se describen en español, sin JSON', () => {
    expect(describeToolRequest('mcp__ares__abrir_app', { nombre: 'calculadora' })).toEqual({ title: 'Abrir aplicación', detail: 'calculadora' });
    expect(describeToolRequest('mcp__ares__abrir_ruta', { ruta: 'D:\\fotos' })).toEqual({ title: 'Abrir carpeta o documento', detail: 'D:\\fotos' });
    expect(describeToolRequest('mcp__ares__ejecutar_script', { nombre: 'a.ps1', argumentos: ['x', 'y z'] }))
      .toEqual({ title: 'Ejecutar script', detail: 'a.ps1 x "y z"' });
    expect(describeToolRequest('mcp__ares__ejecutar_script', { nombre: 'a.ps1' }).detail).toBe('a.ps1');
    expect(() => describeToolRequest('mcp__ares__abrir_app', undefined)).not.toThrow();
    expect(describeToolRequest('mcp__ares__abrir_ruta', { ruta: 'D:\\' + 'x'.repeat(2000) }).detail.length).toBeLessThanOrEqual(600);
  });
});
