type Propuesta = {
  modalidad_propuesta: string | null;
  publicacion_propuesta_en: Date | null;
  retiro_propuesto_en: Date | null;
};
export function erroresPropuesta(propuesta: Propuesta, ahora: Date) {
  const errores: { campo: string; codigo: string; mensaje: string }[] = [];
  const agregar = (campo: string, codigo: string, mensaje: string) =>
    errores.push({ campo, codigo, mensaje });
  const {
    modalidad_propuesta: modalidad,
    publicacion_propuesta_en: publicacion,
    retiro_propuesto_en: retiro,
  } = propuesta;
  if (!['inmediata', 'programada'].includes(modalidad ?? ''))
    agregar(
      'modalidad_propuesta',
      'MODALIDAD_REQUERIDA',
      'Elige publicar al aprobar o programar la publicación.',
    );
  if (modalidad === 'inmediata' && publicacion)
    agregar(
      'publicacion_propuesta_en',
      'FECHA_NO_APLICA',
      'Publicar al aprobar no lleva fecha de publicación propuesta.',
    );
  if (
    modalidad === 'programada' &&
    (!publicacion ||
      !Number.isFinite(publicacion.getTime()) ||
      publicacion <= ahora)
  )
    agregar(
      'publicacion_propuesta_en',
      'PUBLICACION_FUTURA_REQUERIDA',
      'La publicación programada requiere una fecha y hora futuras.',
    );
  if (
    retiro &&
    (!Number.isFinite(retiro.getTime()) ||
      retiro <= ahora ||
      (modalidad === 'programada' && publicacion && retiro <= publicacion))
  )
    agregar(
      'retiro_propuesto_en',
      'RETIRO_INVALIDO',
      'El retiro debe ser futuro y posterior a la publicación propuesta.',
    );
  return errores;
}
