import { erroresPropuesta } from './propuesta-editorial';
describe('Propuesta editorial', () => {
  const ahora = new Date('2030-01-01T12:00:00Z');
  const propuesta = {
    modalidad_propuesta: 'programada',
    publicacion_propuesta_en: new Date('2030-01-01T13:00:00Z'),
    retiro_propuesto_en: null,
  };
  it('exige una fecha estrictamente posterior al instante de envío', () => {
    expect(
      erroresPropuesta(
        { ...propuesta, publicacion_propuesta_en: ahora },
        ahora,
      ),
    ).toEqual([
      expect.objectContaining({ codigo: 'PUBLICACION_FUTURA_REQUERIDA' }),
    ]);
    expect(erroresPropuesta(propuesta, ahora)).toEqual([]);
  });
  it('exige que el retiro de una programada sea posterior a su publicación', () => {
    expect(
      erroresPropuesta(
        {
          ...propuesta,
          retiro_propuesto_en: propuesta.publicacion_propuesta_en,
        },
        ahora,
      ),
    ).toEqual([expect.objectContaining({ codigo: 'RETIRO_INVALIDO' })]);
  });
  it('permite publicar al aprobar sin fechas y rechaza fechas no finitas', () => {
    expect(
      erroresPropuesta(
        {
          modalidad_propuesta: 'inmediata',
          publicacion_propuesta_en: null,
          retiro_propuesto_en: null,
        },
        ahora,
      ),
    ).toEqual([]);
    expect(
      erroresPropuesta(
        { ...propuesta, publicacion_propuesta_en: new Date('incorrecta') },
        ahora,
      ),
    ).toHaveLength(1);
  });
});
