import { describe, it, expect } from 'vitest';
import {
  CAPABILITIES, MCP_PREFIX, capabilityKind, isSensitivePath, blockedReason,
  resolveApp, normalizeApps, DEFAULT_APPS, resolveScript, voiceApprovable,
} from '../src/core/capabilities.js';

const ctx = { home: 'C:\\Users\\maxit' };

describe('capabilities: catálogo y tipo', () => {
  it('CP-01 cada capacidad tiene nombre, descripción y tipo consulta/modificación', () => {
    expect(CAPABILITIES.length).toBeGreaterThanOrEqual(6);
    for (const c of CAPABILITIES) {
      expect(c.name).toMatch(/^[a-z_]+$/);
      expect(c.description.length).toBeGreaterThan(10);
      expect(['query', 'modify']).toContain(c.kind);
    }
  });

  it('CP-02 capabilityKind reconoce mcp__ares__* y rechaza lo desconocido', () => {
    expect(MCP_PREFIX).toBe('mcp__ares__');
    expect(capabilityKind('mcp__ares__listar_apps')).toBe('query');
    expect(capabilityKind('mcp__ares__info_sistema')).toBe('query');
    expect(capabilityKind('mcp__ares__abrir_app')).toBe('modify');
    expect(capabilityKind('mcp__ares__ejecutar_script')).toBe('modify');
    expect(capabilityKind('mcp__ares__borrar_todo')).toBeNull();
    expect(capabilityKind('mcp__otro__listar_apps')).toBeNull();
    expect(capabilityKind('listar_apps')).toBeNull();
    expect(capabilityKind(undefined)).toBeNull();
  });
});

describe('capabilities: rutas sensibles', () => {
  it('CP-03 bloquea carpetas del sistema', () => {
    for (const p of ['C:\\Windows\\System32', 'c:/windows/notepad.exe', 'C:\\Program Files\\x', 'C:\\Program Files (x86)\\y', 'C:\\ProgramData\\z']) {
      expect(isSensitivePath(p, ctx), p).toBe(true);
    }
  });

  it('CP-04 bloquea credenciales del usuario y AppData', () => {
    for (const p of ['C:\\Users\\maxit\\.ssh\\id_rsa', 'C:\\Users\\maxit\\.aws', 'C:\\Users\\maxit\\.claude\\.credentials.json',
      'C:\\Users\\maxit\\AppData\\Roaming\\Microsoft\\Credentials', 'C:\\Users\\maxit\\.gnupg']) {
      expect(isSensitivePath(p, ctx), p).toBe(true);
    }
  });

  it('CP-05 bloquea archivos secretos por nombre en cualquier lugar', () => {
    for (const p of ['D:\\proyecto\\.env', 'D:\\p\\.env.local', 'D:\\p\\cert.pem', 'D:\\p\\server.key', 'D:\\p\\claves.kdbx', 'D:\\p\\credentials.json', 'D:\\p\\id_ed25519']) {
      expect(isSensitivePath(p, ctx), p).toBe(true);
    }
  });

  it('CP-06 el recorrido con .. no escapa del bloqueo', () => {
    expect(isSensitivePath('C:\\Users\\maxit\\Documents\\..\\.ssh', ctx)).toBe(true);
    expect(isSensitivePath('C:\\Users\\maxit\\Desktop\\..\\..\\..\\Windows', ctx)).toBe(true);
  });

  it('CP-07 permite carpetas y documentos comunes', () => {
    for (const p of ['C:\\Users\\maxit\\Documents', 'P:\\Desarrollos\\README.md', 'D:\\fotos\\a.png']) {
      expect(isSensitivePath(p, ctx), p).toBe(false);
    }
  });

  it('CP-08 blockedReason: rutas relativas, UNC, ejecutables y vacías se rechazan con motivo', () => {
    expect(blockedReason('docs\\a.txt', ctx)).toMatch(/absoluta/);
    expect(blockedReason('\\\\servidor\\share\\a.txt', ctx)).toMatch(/red/);
    for (const p of ['D:\\a.exe', 'D:\\b.BAT', 'D:\\c.cmd', 'D:\\d.ps1', 'D:\\e.vbs', 'D:\\f.lnk', 'D:\\g.msi', 'D:\\h.reg', 'D:\\i.hta', 'D:\\j.js', 'D:\\k.scr']) {
      expect(blockedReason(p, ctx), p).toMatch(/ejecutable/);
    }
    expect(blockedReason('', ctx)).toMatch(/vacía/);
    expect(blockedReason(42, ctx)).toMatch(/vacía/);
    expect(blockedReason('C:\\Windows', ctx)).toMatch(/sensible/);
    expect(blockedReason('D:\\fotos', ctx)).toBeNull();
  });

  // Ataques hallados el 2026-11-06 (prueba con el sistema de archivos real).
  it('CP-08a ATAQUE: puntos y espacios finales (Windows los ignora) no esquivan el bloqueo', () => {
    for (const p of ['C:\\Windows.', 'C:\\Windows..\\System32', 'C:\\Windows. .', 'C:\\Users\\maxit\\.ssh.', 'C:\\Users\\maxit\\.ssh.\\id_rsa', 'D:\\proyecto\\.env.']) {
      expect(blockedReason(p, ctx), p).toMatch(/sensible/);
    }
    for (const p of ['D:\\a.exe.', 'D:\\a.hta.', 'D:\\a.exe. ', 'D:\\a.bat..']) {
      expect(blockedReason(p, ctx), p).toMatch(/ejecutable/);
    }
  });

  it('CP-08b ATAQUE: tipos que ejecutan código o montan discos al abrirse se rechazan', () => {
    const ext = ['msc', 'chm', 'py', 'pyw', 'pyz', 'settingcontent-ms', 'library-ms', 'search-ms', 'searchconnector-ms',
      'appx', 'appxbundle', 'msix', 'msixbundle', 'diagcab', 'ws', 'iso', 'img', 'vhd', 'vhdx', 'xll', 'website',
      'gadget', 'dll', 'sys', 'ocx', 'jnlp', 'xbap', 'mst', 'theme', 'themepack', 'ps1xml', 'psc1', 'mde', 'ade'];
    for (const e of ext) expect(blockedReason(`D:\\x.${e}`, ctx), e).toMatch(/ejecutable/);
    for (const e of ext) expect(blockedReason(`D:\\x.${e.toUpperCase()}`, ctx), e).toMatch(/ejecutable/);
  });

  it('CP-08c documentos y carpetas comunes siguen permitidos (sin falsos positivos)', () => {
    for (const p of ['D:\\informe.pdf', 'D:\\notas.txt', 'D:\\planilla.xlsx', 'D:\\foto.png', 'D:\\v1.2.0', 'D:\\carpeta.con.puntos', 'C:\\Users\\maxit\\Documents']) {
      expect(blockedReason(p, ctx), p).toBeNull();
    }
  });
});

describe('capabilities: aplicaciones', () => {
  it('CP-09 resolveApp encuentra apps del catálogo sin importar mayúsculas ni tildes', () => {
    expect(resolveApp('Bloc de notas', DEFAULT_APPS)).toMatchObject({ type: 'exe', target: 'notepad.exe' });
    expect(resolveApp('calculadora', DEFAULT_APPS)).toMatchObject({ type: 'exe', target: 'calc.exe' });
    expect(resolveApp('CONFIGURACIÓN', DEFAULT_APPS)).toMatchObject({ type: 'uri', target: 'ms-settings:' });
  });

  // 2026-11-16: apps instaladas en el equipo del Señor (Get-StartApps). Las de la Store y las
  // que no tienen enlace propio se abren por su AppID con el shell de Windows.
  it('CP-18 el catálogo suma las apps instaladas con su AppID y sus nombres comunes', () => {
    const cases = {
      whatsapp: '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App',
      teams: 'MSTeams_8wekyb3d8bbwe!MSTeams', 'microsoft teams': 'MSTeams_8wekyb3d8bbwe!MSTeams',
      zoom: 'zoom.us.Zoom Video Meetings',
      outlook: 'Microsoft.OutlookForWindows_8wekyb3d8bbwe!Microsoft.OutlookforWindows',
      terminal: 'Microsoft.WindowsTerminal_8wekyb3d8bbwe!App',
      'microsoft store': 'Microsoft.WindowsStore_8wekyb3d8bbwe!App', tienda: 'Microsoft.WindowsStore_8wekyb3d8bbwe!App',
      reloj: 'Microsoft.WindowsAlarms_8wekyb3d8bbwe!App', alarmas: 'Microsoft.WindowsAlarms_8wekyb3d8bbwe!App',
      'Cámara': 'Microsoft.WindowsCamera_8wekyb3d8bbwe!App',
      recortes: 'Microsoft.ScreenSketch_8wekyb3d8bbwe!App', 'herramienta recortes': 'Microsoft.ScreenSketch_8wekyb3d8bbwe!App',
      chrome: 'Chrome', 'Google Chrome': 'Chrome', edge: 'MSEdge', 'microsoft edge': 'MSEdge',
    };
    for (const [name, id] of Object.entries(cases)) expect(resolveApp(name, DEFAULT_APPS), name).toMatchObject({ type: 'appx', target: id });
    expect(resolveApp('spotify', DEFAULT_APPS)).toBeNull(); // no está instalado en este equipo
  });

  it('CP-10 resolveApp no acepta nombres fuera del catálogo ni rutas', () => {
    expect(resolveApp('cmd', DEFAULT_APPS)).toBeNull();
    expect(resolveApp('C:\\Windows\\System32\\cmd.exe', DEFAULT_APPS)).toBeNull();
    expect(resolveApp('', DEFAULT_APPS)).toBeNull();
    expect(resolveApp('__proto__', DEFAULT_APPS)).toBeNull();
  });

  it('CP-11 normalizeApps acepta solo .exe absolutos existentes fuera de rutas bloqueadas', () => {
    const exists = (p) => p !== 'D:\\no\\existe.exe';
    const apps = normalizeApps({
      'Mi editor': 'D:\\Herramientas\\editor.exe',
      malo1: 'D:\\x\\script.bat',
      malo2: 'relativo.exe',
      malo3: 'D:\\no\\existe.exe',
      malo4: 42,
    }, { ...ctx, exists });
    expect(Object.keys(apps)).toEqual(['mi editor']);
    expect(apps['mi editor']).toMatchObject({ type: 'exe', target: 'D:\\Herramientas\\editor.exe' });
    expect(normalizeApps(null, ctx)).toEqual({});
  });
});

describe('capabilities: scripts', () => {
  const dir = 'P:\\Desarrollos\\Sistema\\scripts';
  const listing = ['backup.ps1', 'limpiar.cmd', 'informe.py', 'tarea.mjs', 'leeme.txt'];

  it('CP-12 resolveScript arma el comando según la extensión, sin shell', () => {
    expect(resolveScript('backup.ps1', [], { dir, listing })).toEqual({
      command: 'powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `${dir}\\backup.ps1`],
    });
    expect(resolveScript('limpiar.cmd', ['a'], { dir, listing })).toEqual({ command: 'cmd.exe', args: ['/d', '/c', `${dir}\\limpiar.cmd`, 'a'] });
    expect(resolveScript('informe.py', [], { dir, listing }).command).toBe('python');
    expect(resolveScript('informe.py', [], { dir, listing }).args[0]).toBe('-I');
    expect(resolveScript('tarea.mjs', [], { dir, listing }).command).toBe('node');
  });

  it('CP-13 resolveScript rechaza lo que no está en la carpeta, extensiones no ejecutables y recorridos', () => {
    expect(() => resolveScript('otro.ps1', [], { dir, listing })).toThrow(/no existe/);
    expect(() => resolveScript('leeme.txt', [], { dir, listing })).toThrow(/tipo/);
    expect(() => resolveScript('..\\..\\x.ps1', [], { dir, listing })).toThrow(/nombre/);
    expect(() => resolveScript('a/b.ps1', [], { dir, listing })).toThrow(/nombre/);
  });

  it('CP-14 resolveScript rechaza argumentos con metacaracteres de cmd/PowerShell', () => {
    for (const bad of ['a & del x', 'a|b', 'x > y', '%PATH%', '"q"', 'a^b', '!x!', '$(x)', '`x', 'a;b']) {
      expect(() => resolveScript('limpiar.cmd', [bad], { dir, listing }), bad).toThrow(/argumento/);
    }
    expect(() => resolveScript('limpiar.cmd', ['1', '2', '3', '4', '5', '6'], { dir, listing })).toThrow(/argumentos/);
    expect(resolveScript('limpiar.cmd', ['D:\\datos\\a.txt', '--rapido', 'v1.2'], { dir, listing }).args.slice(3)).toEqual(['D:\\datos\\a.txt', '--rapido', 'v1.2']);
  });
});

describe('capabilities: aprobación por voz ("Confirmo")', () => {
  const exists = (p) => p === 'D:\\existe.txt';
  it('CP-15 comandos del sistema y scripts exigen clic', () => {
    expect(voiceApprovable('Bash', { command: 'ls' }, { exists })).toBe(false);
    expect(voiceApprovable('PowerShell', { command: 'dir' }, { exists })).toBe(false);
    expect(voiceApprovable('mcp__ares__ejecutar_script', { nombre: 'a.ps1' }, { exists })).toBe(false);
  });

  it('CP-16 sobrescribir exige clic; crear o editar se confirma por voz', () => {
    expect(voiceApprovable('Write', { file_path: 'D:\\existe.txt' }, { exists })).toBe(false);
    expect(voiceApprovable('Write', { file_path: 'D:\\nuevo.txt' }, { exists })).toBe(true);
    expect(voiceApprovable('Write', {}, { exists })).toBe(false);
    expect(voiceApprovable('Edit', { file_path: 'D:\\existe.txt' }, { exists })).toBe(true);
    expect(voiceApprovable('NotebookEdit', { notebook_path: 'D:\\n.ipynb' }, { exists })).toBe(true);
  });

  it('CP-17 abrir apps y rutas se confirma por voz; borrar o lo desconocido exige clic', () => {
    expect(voiceApprovable('mcp__ares__abrir_app', { nombre: 'calculadora' }, { exists })).toBe(true);
    expect(voiceApprovable('mcp__ares__abrir_ruta', { ruta: 'D:\\fotos' }, { exists })).toBe(true);
    expect(voiceApprovable('mcp__x__delete_file', {}, { exists })).toBe(false);
    expect(voiceApprovable('mcp__x__algo', {}, { exists })).toBe(false);
    expect(voiceApprovable('', {}, { exists })).toBe(false);
  });
});
