import { portadaCompatible } from '../multimedia/limites-multimedia';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../base-datos/prisma.service';
import { Prisma } from '../generado/prisma/client';

type Resultado = 'publicadas' | 'expiradas' | 'canceladas' | 'omitidas';

@Injectable()
export class PublicacionesService {
  private readonly logger = new Logger(PublicacionesService.name);
  constructor(private readonly prisma: PrismaService) {}

  async ejecutarCiclo(ahora?: Date) {
    const caducidad = await this.retirarVencidas(ahora);
    const programacion = await this.ejecutarPendientes(ahora);
    return {
      ...programacion,
      retiradas: caducidad.retiradas,
      errores: programacion.errores + caducidad.errores,
    };
  }

  async retirarVencidas(fechaPrueba?: Date) {
    const corte = fechaPrueba ?? new Date();
    if (!Number.isFinite(corte.getTime()))
      throw new Error('La fecha de ejecución no es válida.');
    const resumen = { retiradas: 0, errores: 0 };
    let ultimo: string | undefined;
    for (;;) {
      const lote = await this.prisma.noticia.findMany({
        where: {
          estado_publicacion: 'publicada',
          retiro_programado_en: { lte: corte },
          ...(ultimo ? { id_noticia: { gt: ultimo } } : {}),
        },
        select: { id_noticia: true },
        orderBy: { id_noticia: 'asc' },
        take: 50,
      });
      if (!lote.length) break;
      for (const candidata of lote) {
        try {
          const retirada = await this.prisma.$transaction(
            async (tx) => {
              await tx.$queryRaw`SELECT id_noticia FROM noticia WHERE id_noticia = ${candidata.id_noticia}::uuid FOR UPDATE`;
              const n = await tx.noticia.findUniqueOrThrow({
                where: candidata,
              });
              const ahora = fechaPrueba ?? new Date();
              if (
                n.estado_publicacion !== 'publicada' ||
                !n.retiro_programado_en ||
                n.retiro_programado_en > ahora
              )
                return false;
              await tx.noticia.update({
                where: candidata,
                data: { estado_publicacion: 'expirada', actualizada_en: ahora },
              });
              await tx.noticiaDestacada.updateMany({
                where: { id_noticia: n.id_noticia, activo: true },
                data: { activo: false, finalizada_en: ahora },
              });
              await tx.eventoHistorial.create({
                data: {
                  id_noticia: n.id_noticia,
                  id_version_noticia: n.id_version_publica,
                  origen: 'sistema',
                  accion: 'noticia_expirada',
                  ocurrido_en: ahora,
                  motivo: 'Finalizó la vigencia autorizada de la publicación.',
                  detalle: {
                    estado_publicacion_anterior: 'publicada',
                    estado_publicacion_nuevo: 'expirada',
                    retiro_autorizado_en: n.retiro_programado_en.toISOString(),
                    procesada_en: ahora.toISOString(),
                  },
                },
              });
              return true;
            },
            { timeout: 10000 },
          );
          if (retirada) resumen.retiradas++;
        } catch {
          resumen.errores++;
          this.logger.error(
            `No se registró la caducidad de ${candidata.id_noticia}. Se reintentará; la API pública sigue comprobando su vigencia.`,
          );
        }
      }
      ultimo = lote[lote.length - 1].id_noticia;
    }
    return resumen;
  }

  async ejecutarPendientes(ahora?: Date) {
    const corte = ahora ?? new Date();
    if (!Number.isFinite(corte.getTime()))
      throw new Error('La fecha de ejecución no es válida.');
    const resumen = {
      publicadas: 0,
      expiradas: 0,
      canceladas: 0,
      omitidas: 0,
      errores: 0,
    };
    let ultimo: string | undefined;
    for (;;) {
      const lote = await this.prisma.programacionPublicacion.findMany({
        where: {
          estado: 'pendiente',
          publicacion_autorizada_en: { lte: corte },
          ...(ultimo ? { id_programacion_publicacion: { gt: ultimo } } : {}),
        },
        select: { id_programacion_publicacion: true, id_noticia: true },
        orderBy: { id_programacion_publicacion: 'asc' },
        take: 50,
      });
      if (!lote.length) break;
      for (const candidata of lote) {
        try {
          const resultado = await this.ejecutarUna(
            candidata.id_programacion_publicacion,
            candidata.id_noticia,
            ahora,
          );
          resumen[resultado]++;
        } catch {
          resumen.errores++;
          this.logger.error(
            `No se ejecutó la programación ${candidata.id_programacion_publicacion}. Sigue pendiente para reintentar; revisar el estado de la programación.`,
          );
        }
      }
      ultimo = lote[lote.length - 1].id_programacion_publicacion;
    }
    return resumen;
  }

  private ejecutarUna(
    id: string,
    idNoticia: string,
    fechaPrueba?: Date,
  ): Promise<Resultado> {
    return this.prisma.$transaction(
      async (tx) => {
        // Mismo orden que las decisiones editoriales: noticia antes de programación/destacado.
        await tx.$queryRaw`SELECT id_noticia FROM noticia WHERE id_noticia = ${idNoticia}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id_programacion_publicacion FROM programacion_publicacion WHERE id_programacion_publicacion = ${id}::uuid FOR UPDATE`;
        const p = await tx.programacionPublicacion.findUnique({
          where: { id_programacion_publicacion: id },
          include: {
            noticia: true,
            version: {
              include: {
                usos_multimedia: {
                  where: { funcion: 'portada' },
                  include: { recurso: true },
                },
              },
            },
            revision: true,
          },
        });
        const ahora = fechaPrueba ?? new Date();
        if (
          !p ||
          p.estado !== 'pendiente' ||
          p.publicacion_autorizada_en > ahora
        )
          return 'omitidas';
        const n = p.noticia;
        const valida =
          !n.enviada_papelera_en &&
          n.estado_publicacion !== 'despublicada' &&
          p.version.estado_trabajo === 'cerrada' &&
          p.version.usos_multimedia.every((u) =>
            portadaCompatible(u.recurso.ancho_px, u.recurso.alto_px),
          ) &&
          p.revision.decision === 'aprobada' &&
          p.revision.modalidad_autorizada === 'programada' &&
          p.revision.decidida_en <= ahora &&
          p.revision.publicacion_autorizada_en !== null &&
          p.revision.publicacion_autorizada_en <= ahora;
        if (!valida) {
          await tx.programacionPublicacion.update({
            where: { id_programacion_publicacion: id },
            data: { estado: 'cancelada', cerrada_en: ahora },
          });
          if (n.estado_publicacion === 'programada' && !n.enviada_papelera_en) {
            await tx.noticia.update({
              where: { id_noticia: n.id_noticia },
              data: {
                estado_publicacion: n.id_version_publica
                  ? 'despublicada'
                  : 'sin_publicar',
                actualizada_en: ahora,
              },
            });
          }
          await this.registrar(tx, p, ahora, 'programacion_cancelada', {
            motivo:
              'La autorización o la noticia ya no permiten ejecutar esta programación.',
          });
          return 'canceladas';
        }
        if (p.retiro_autorizado_en && p.retiro_autorizado_en <= ahora) {
          await tx.programacionPublicacion.update({
            where: { id_programacion_publicacion: id },
            data: { estado: 'expirada', cerrada_en: ahora },
          });
          // Una corrección fuera de vigencia no retira ni reemplaza la versión pública anterior.
          if (n.estado_publicacion === 'programada')
            await tx.noticia.update({
              where: { id_noticia: n.id_noticia },
              data: { estado_publicacion: 'expirada', actualizada_en: ahora },
            });
          await this.registrar(tx, p, ahora, 'programacion_expirada', {
            motivo:
              'La vigencia terminó antes de poder ejecutar la publicación.',
          });
          return 'expiradas';
        }

        const destacado = this.leerDestacado(p.revision.contenido_evaluado);
        // Se comparte con la aprobación inmediata para respetar las cinco posiciones únicas.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(1110, 2)`;
        const posicionOcupada =
          destacado.destacar &&
          !!(await tx.noticiaDestacada.findFirst({
            where: {
              activo: true,
              posicion: destacado.posicion!,
              id_noticia: { not: n.id_noticia },
            },
          }));
        const destacar = destacado.destacar && !posicionOcupada;
        if (posicionOcupada) {
          const motivo =
            'La posición autorizada estaba ocupada. La noticia se publicó sin destacar.';
          await this.registrar(tx, p, ahora, 'destacado_programado_omitido', {
            motivo,
            posicion_destacado: destacado.posicion,
          });
          await tx.notificacion.createMany({
            data: [
              ...new Set([n.id_usuario_editor, p.id_usuario_supervisor]),
            ].map((id_usuario_destinatario) => ({
              id_usuario_destinatario,
              id_noticia: n.id_noticia,
              id_revision_editorial: p.id_revision_editorial,
              tipo: 'destacado_programado_omitido',
              mensaje: motivo,
              creada_en: ahora,
            })),
          });
        }
        const conservaFecha =
          n.estado_publicacion === 'publicada' &&
          n.id_version_publica !== null &&
          (!n.retiro_programado_en || n.retiro_programado_en > ahora);
        await tx.noticia.update({
          where: { id_noticia: n.id_noticia },
          data: {
            estado_publicacion: 'publicada',
            id_version_publica: p.id_version_noticia,
            publicada_en: conservaFecha ? (n.publicada_en ?? ahora) : ahora,
            retiro_programado_en: p.retiro_autorizado_en,
            actualizada_en: ahora,
          },
        });
        await tx.noticiaDestacada.updateMany({
          where: { id_noticia: n.id_noticia, activo: true },
          data: { activo: false, finalizada_en: ahora },
        });
        if (destacar)
          await tx.noticiaDestacada.create({
            data: {
              id_noticia: n.id_noticia,
              id_usuario_supervisor: p.id_usuario_supervisor,
              posicion: destacado.posicion!,
              confirmada_en: ahora,
            },
          });
        await tx.programacionPublicacion.update({
          where: { id_programacion_publicacion: id },
          data: { estado: 'ejecutada', ejecutada_en: ahora, cerrada_en: ahora },
        });
        await this.registrar(tx, p, ahora, 'noticia_publicada', {
          id_version_publica_anterior: n.id_version_publica,
          estado_publicacion_anterior: n.estado_publicacion,
          destacar,
          posicion_destacado: destacar ? destacado.posicion : null,
        });
        return 'publicadas';
      },
      { timeout: 10000 },
    );
  }

  private leerDestacado(copia: Prisma.JsonValue) {
    const a =
      copia && typeof copia === 'object' && !Array.isArray(copia)
        ? copia.autorizacion
        : null;
    if (
      !a ||
      typeof a !== 'object' ||
      Array.isArray(a) ||
      typeof a.destacar !== 'boolean'
    )
      throw new Error(
        'Falta la autorización de destacado conservada en la revisión.',
      );
    const posicion = a.posicion_destacado;
    if (
      a.destacar &&
      (typeof posicion !== 'number' ||
        !Number.isInteger(posicion) ||
        posicion < 1 ||
        posicion > 5)
    )
      throw new Error('La posición autorizada no es válida.');
    return {
      destacar: a.destacar,
      posicion: a.destacar ? (posicion as number) : null,
    };
  }

  private registrar(
    tx: Prisma.TransactionClient,
    p: {
      id_programacion_publicacion: string;
      id_noticia: string;
      id_version_noticia: string;
      id_revision_editorial: string;
      publicacion_autorizada_en: Date;
      retiro_autorizado_en: Date | null;
    },
    ahora: Date,
    accion: string,
    detalle: Prisma.InputJsonObject,
  ) {
    return tx.eventoHistorial.create({
      data: {
        id_noticia: p.id_noticia,
        id_version_noticia: p.id_version_noticia,
        origen: 'sistema',
        accion,
        ocurrido_en: ahora,
        detalle: {
          ...detalle,
          id_programacion_publicacion: p.id_programacion_publicacion,
          id_revision_editorial: p.id_revision_editorial,
          publicacion_autorizada_en: p.publicacion_autorizada_en.toISOString(),
          retiro_autorizado_en: p.retiro_autorizado_en?.toISOString() ?? null,
          procesada_en: ahora.toISOString(),
          ejecutada_en:
            accion === 'noticia_publicada' ? ahora.toISOString() : null,
        },
      },
    });
  }
}
