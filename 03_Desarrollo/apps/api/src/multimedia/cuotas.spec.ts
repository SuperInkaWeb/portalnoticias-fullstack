import { limitesPeriodo, DURACION_PERIODO } from './cuotas.service';
import { ocultarLocalizadores } from './privacidad-imagenes.interceptor';
describe('Periodos y privacidad multimedia', () => {
  it('usa 30 días consecutivos, conserva el ancla y recupera después de inactividad', () => {
    const inicio = new Date('2026-12-15T05:00:00Z');
    expect(
      limitesPeriodo(inicio, new Date(inicio.getTime() + DURACION_PERIODO - 1))
        .inicio,
    ).toEqual(inicio);
    expect(
      limitesPeriodo(
        inicio,
        new Date(inicio.getTime() + DURACION_PERIODO),
      ).inicio.getTime(),
    ).toBe(inicio.getTime() + DURACION_PERIODO);
    expect(
      limitesPeriodo(
        inicio,
        new Date(inicio.getTime() + DURACION_PERIODO * 8 + 3),
      ).fin.getTime(),
    ).toBe(inicio.getTime() + DURACION_PERIODO * 9);
  });
  it('oculta localizadores incluso en HTML e historiales; conserva vídeo YouTube', () => {
    const url =
      'https://res.cloudinary.com/prueba/image/authenticated/imagen.png';
    const id = '00000000-0000-4000-8000-000000000001';
    const r = ocultarLocalizadores(
      {
        recurso: {
          id_recurso_multimedia: id,
          tipo: 'imagen',
          ubicacion: url,
          identificador_externo: 'interno',
          espacio_proveedor: 'prueba',
        },
        copia: { cuerpo_html: `<img src="${url}">` },
        video: 'https://www.youtube.com/watch?v=abcdefghijk',
      },
      new Map([[url, id]]),
    );
    const json = JSON.stringify(r);
    expect(json).not.toContain('res.cloudinary.com');
    expect(json).not.toContain('interno');
    expect(json).toContain(`/api/multimedia/imagenes/${id}/contenido`);
    expect(json).toContain('youtube.com');
  });
});
