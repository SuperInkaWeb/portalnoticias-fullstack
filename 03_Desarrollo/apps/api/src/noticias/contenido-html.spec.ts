import { analizarCuerpo, sanearCuerpo } from './contenido-html';

describe('HTML editorial', () => {
  it('elimina scripts, eventos, CSS y esquemas ejecutables conservando estructura y enlaces seguros', () => {
    const limpio = sanearCuerpo(
      '<h2 onclick="alert(1)">Título</h2><script>alert(1)</script><p style="position:fixed"><strong>Texto</strong><a href="javascript:alert(1)">inseguro</a><a href="https://example.com" target="_blank">fuente</a></p>',
    );
    expect(limpio).toContain('<h2>Título</h2>');
    expect(limpio).toContain('<strong>Texto</strong>');
    expect(limpio).toContain('rel="noopener noreferrer"');
    expect(limpio).not.toMatch(/script|onclick|style=|javascript:/);
  });

  it('conserva únicamente imágenes Cloudinary e inserciones HTTPS de YouTube normalizadas', () => {
    const limpio = sanearCuerpo(
      '<img src="https://evil.example/foto.png"><img src="data:image/png;base64,AAAA"><img src="https://res.cloudinary.com/demo/image/upload/foto.png" alt="Escena" data-recurso-id="abc" onerror="alert(1)"><iframe src="https://www.youtube.com/embed/M7lc1UVf-VE?autoplay=1"></iframe><iframe src="https://evil.example/embed/M7lc1UVf-VE"></iframe>',
    );
    const cuerpo = analizarCuerpo(limpio);
    expect(cuerpo.imagenes).toHaveLength(1);
    expect(cuerpo.imagenes[0]).toMatchObject({ id: 'abc', alt: 'Escena' });
    expect(cuerpo.videos).toEqual([
      'https://www.youtube.com/embed/M7lc1UVf-VE',
    ]);
    expect(limpio).not.toMatch(/evil\.example|data:image|onerror|autoplay/);
  });

  it('distingue un cuerpo vacío, espacios HTML y texto real sin imponer un mínimo de palabras', () => {
    for (const html of [null, '', '<p><br></p>', '<p>&nbsp;&#8203; </p>'])
      expect(analizarCuerpo(html).tieneTexto).toBe(false);
    expect(analizarCuerpo('<p>Noticia.</p>').tieneTexto).toBe(true);
  });
});
