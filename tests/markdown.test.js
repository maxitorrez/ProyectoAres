import { describe, it, expect } from 'vitest';
import { renderMarkdown } from '../src/core/markdown.js';

describe('renderMarkdown (seguridad y formato)', () => {
  it('MD-01 escapa HTML (sin inyección de scripts)', () => {
    const html = renderMarkdown('<img src=x onerror=alert(1)> <script>alert(2)</script>');
    expect(html).not.toMatch(/<img|<script/i);
    expect(html).toContain('&lt;script&gt;');
  });

  it('MD-02 bloques de código con lenguaje y contenido escapado', () => {
    const html = renderMarkdown('```js\nconst a = "<b>";\n```');
    expect(html).toContain('<pre><code data-lang="js">');
    expect(html).toContain('const a = &quot;&lt;b&gt;&quot;;');
  });

  it('MD-03 código en línea, negrita y cursiva', () => {
    const html = renderMarkdown('Usá `npm test` **ya** y *luego*');
    expect(html).toContain('<code>npm test</code>');
    expect(html).toContain('<strong>ya</strong>');
    expect(html).toContain('<em>luego</em>');
  });

  it('MD-04 no aplica formato dentro de código en línea', () => {
    expect(renderMarkdown('`**no**`')).toContain('<code>**no**</code>');
  });

  it('MD-05 listas con viñetas y numeradas', () => {
    expect(renderMarkdown('- uno\n- dos')).toBe('<ul><li>uno</li><li>dos</li></ul>');
    expect(renderMarkdown('1. uno\n2. dos')).toBe('<ol><li>uno</li><li>dos</li></ol>');
  });

  it('MD-06 títulos y párrafos', () => {
    expect(renderMarkdown('## Título')).toBe('<h4>Título</h4>');
    expect(renderMarkdown('hola\nmundo\n\notro')).toBe('<p>hola<br>mundo</p><p>otro</p>');
  });

  it('MD-07 enlaces solo http(s), sin javascript:', () => {
    expect(renderMarkdown('[ok](https://a.com)')).toContain('<a href="https://a.com"');
    expect(renderMarkdown('[mal](javascript:alert(1))')).not.toContain('href="javascript');
  });

  it('MD-08 entrada vacía o no string', () => {
    expect(renderMarkdown('')).toBe('');
    expect(renderMarkdown(undefined)).toBe('');
  });
});
