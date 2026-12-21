import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../generado/prisma/client';
import type { ListarPublicacionesDto } from './dto/listar-publicaciones.dto';

export function rangoPublico(consulta: ListarPublicacionesDto, ahora: Date) {
  if (consulta.periodo && (consulta.desde || consulta.hasta))
    throw new BadRequestException(
      'Elige un período o un rango de fechas, no ambos.',
    );
  const dias = { '24h': 1, '7d': 7, '30d': 30 }[consulta.periodo ?? ''];
  const desde = dias
    ? new Date(ahora.getTime() - dias * 86400000)
    : consulta.desde
      ? new Date(consulta.desde)
      : undefined;
  const hasta = consulta.hasta ? new Date(consulta.hasta) : undefined;
  if (desde && hasta && desde >= hasta)
    throw new BadRequestException(
      'La fecha inicial debe ser anterior a la fecha final.',
    );
  return { desde, hasta };
}

// Los valores del lector se enlazan como parámetros; nunca forman SQL ejecutable.
export function candidatasBusqueda(
  consulta: ListarPublicacionesDto,
  ahora: Date,
  rango: ReturnType<typeof rangoPublico>,
) {
  return Prisma.sql`WITH candidatas AS (
    SELECT n.id_noticia, n.publicada_en,
      setweight(to_tsvector('spanish', translate(lower(coalesce(v.titulo, '')), 'áéíóúü', 'aeiouu')), 'A') ||
      setweight(to_tsvector('spanish', translate(lower(coalesce(v.resumen_breve, '')), 'áéíóúü', 'aeiouu')), 'B') ||
      setweight(to_tsvector('spanish', translate(lower(regexp_replace(regexp_replace(coalesce(v.cuerpo_html, ''), '<[^>]*>', ' ', 'g'), '&[a-zA-Z0-9#]+;', ' ', 'g')), 'áéíóúü', 'aeiouu')), 'C') AS documento
    FROM noticia n JOIN version_noticia v ON v.id_version_noticia = n.id_version_publica
    WHERE n.estado_publicacion = 'publicada' AND n.enviada_papelera_en IS NULL
      AND n.publicada_en <= ${ahora}
      AND (n.retiro_programado_en IS NULL OR n.retiro_programado_en > ${ahora})
      AND v.estado_trabajo = 'cerrada'
      AND (EXISTS (SELECT 1 FROM revision_editorial r
        WHERE r.id_version_noticia = v.id_version_noticia AND r.decision = 'aprobada'
          AND r.decidida_en <= ${ahora} AND r.publicacion_autorizada_en <= ${ahora}
          AND r.modalidad_autorizada IN ('inmediata', 'programada'))
        OR (v.numero = 1 AND EXISTS (SELECT 1 FROM evento_historial e
          WHERE e.id_noticia = n.id_noticia AND e.id_version_noticia = v.id_version_noticia
            AND e.origen IN ('usuario', 'sistema') AND e.accion = 'publicacion_institucional_inicial'
            AND e.id_elemento = 'superinka-institucional-inicial-v1' AND e.ocurrido_en <= ${ahora})))
      ${consulta.id_seccion ? Prisma.sql`AND v.id_seccion = ${consulta.id_seccion}::uuid` : Prisma.empty}
      ${consulta.id_categoria ? Prisma.sql`AND v.id_categoria = ${consulta.id_categoria}::uuid` : Prisma.empty}
      ${consulta.formato ? Prisma.sql`AND v.formato = ${consulta.formato}` : Prisma.empty}
      ${rango.desde ? Prisma.sql`AND n.publicada_en >= ${rango.desde}` : Prisma.empty}
      ${rango.hasta ? Prisma.sql`AND n.publicada_en < ${rango.hasta}` : Prisma.empty}
  ), consulta AS (SELECT websearch_to_tsquery('spanish', translate(lower(${consulta.q!.trim()}), 'áéíóúü', 'aeiouu')) AS texto)`;
}
