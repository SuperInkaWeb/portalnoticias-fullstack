import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../base-datos/prisma.service';
import { Prisma } from '../generado/prisma/client';
import {
  DETALLE,
  DETALLE_ADMIN,
  NoticiasService,
} from '../noticias/noticias.service';
import type { NoticiaConVersion } from '../noticias/noticias.service';
import { erroresPropuesta } from '../noticias/propuesta-editorial';
import type {
  AprobarRevisionDto,
  BandejaRevisionDto,
  DevolverRevisionDto,
  DespublicarNoticiaDto,
} from './dto/revision.dto';

export function alcanceVersionesSupervision(admin: boolean): Prisma.NoticiaWhereInput {
  return admin
    ? { versiones: { some: { estado_trabajo: { in: ['pendiente_aprobacion', 'cerrada'] } } } }
    : {
        enviada_papelera_en: null,
        OR: [
          { versiones: { some: { enviada_en: { not: null } } } },
          { id_version_publica: { not: null } },
        ],
      };
}

@Injectable()
export class SupervisionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly noticias: NoticiasService,
  ) {}

  despublicar(supervisor: string, id: string, datos: DespublicarNoticiaDto) {
    return this.resolver(supervisor, id, async (tx, noticia) => {
      await this.retirarEnTransaccion(tx, noticia, supervisor, datos);
      return this.cargar(tx, id, supervisor);
    });
  }

  async retirarEnTransaccion(
    tx: Prisma.TransactionClient,
    noticia: NoticiaConVersion,
    supervisor: string,
    datos: DespublicarNoticiaDto,
  ) {
    const id = noticia.id_noticia;
    if (
      !noticia.id_version_publica ||
      noticia.id_version_publica !== datos.id_version_publica.toLowerCase()
    )
      throw new ConflictException(
        'La versión pública cambió. Consulta de nuevo la noticia antes de retirarla.',
      );
    if (noticia.estado_publicacion === 'despublicada') return;
    const ahora = new Date();
    if (
      noticia.estado_publicacion !== 'publicada' ||
      (noticia.retiro_programado_en && noticia.retiro_programado_en <= ahora)
    )
      throw new ConflictException(
        'Solo se puede despublicar una noticia publicada y vigente.',
      );
    await tx.programacionPublicacion.updateMany({
      where: { id_noticia: id, estado: 'pendiente' },
      data: { estado: 'cancelada', cerrada_en: ahora },
    });
    await tx.noticiaDestacada.updateMany({
      where: { id_noticia: id, activo: true },
      data: { activo: false, finalizada_en: ahora },
    });
    await tx.noticia.update({
      where: { id_noticia: id },
      data: { estado_publicacion: 'despublicada', actualizada_en: ahora },
    });
    await tx.eventoHistorial.create({
      data: {
        id_noticia: id,
        id_version_noticia: noticia.id_version_publica,
        id_usuario_actor: supervisor,
        origen: 'usuario',
        accion: 'noticia_despublicada',
        motivo: datos.motivo,
        ocurrido_en: ahora,
        detalle: {
          estado_publicacion_anterior: 'publicada',
          estado_publicacion_nuevo: 'despublicada',
          programaciones_pendientes_canceladas: true,
        },
      },
    });
  }

  async listar(consulta: BandejaRevisionDto, actor?: string) {
    const administrador = actor
      ? !!(await this.prisma.usuario.findFirst({
          where: {
            id_usuario: actor,
            activo: true,
            rol: { codigo: 'superadmin' },
          },
        }))
      : false;
    const pagina = Number(consulta.pagina ?? 1),
      limite = Number(consulta.limite ?? 20);
    const estado = consulta.estado_trabajo ?? 'pendiente_aprobacion';
    const buscar = consulta.buscar?.replace(/[\\%_]/g, '\\$&');
    const equipo = actor
      ? Prisma.sql`AND (EXISTS (SELECT 1 FROM usuario a JOIN rol r ON r.id_rol = a.id_rol WHERE a.id_usuario = ${actor}::uuid AND a.activo = true AND r.codigo = 'superadmin') OR EXISTS (SELECT 1 FROM usuario e WHERE e.id_usuario = n.id_usuario_editor AND e.id_supervisor = ${actor}::uuid))`
      : Prisma.sql`AND false`;
    const origen = Prisma.sql`FROM noticia n JOIN LATERAL (
      SELECT titulo, estado_trabajo, enviada_en, id_seccion FROM version_noticia
      WHERE id_noticia = n.id_noticia ${administrador ? Prisma.sql`AND estado_trabajo IN ('pendiente_aprobacion', 'cerrada')` : Prisma.empty} ORDER BY numero DESC LIMIT 1
    ) v ON true WHERE n.enviada_papelera_en IS NULL
      AND (v.enviada_en IS NOT NULL OR n.id_version_publica IS NOT NULL) ${equipo}
      ${estado === 'todos' ? Prisma.empty : Prisma.sql`AND v.estado_trabajo = ${estado}`}
      ${buscar === undefined ? Prisma.empty : Prisma.sql`AND v.titulo ILIKE ${'%' + buscar + '%'}`}
      ${consulta.estado_publicacion === undefined ? Prisma.empty : Prisma.sql`AND n.estado_publicacion = ${consulta.estado_publicacion}`}
      ${consulta.id_usuario_editor === undefined ? Prisma.empty : Prisma.sql`AND n.id_usuario_editor = ${consulta.id_usuario_editor}::uuid`}
      ${consulta.id_seccion === undefined ? Prisma.empty : Prisma.sql`AND v.id_seccion = ${consulta.id_seccion}::uuid`}`;
    return this.prisma.$transaction(
      async (tx) => {
        // Totales de la bandeja completa; no dependen de filtros ni paginación.
        const [resumen] = await tx.$queryRaw<
          Record<string, number>[]
        >(Prisma.sql`
          SELECT count(*) FILTER (WHERE v.estado_trabajo = 'pendiente_aprobacion')::int AS pendientes,
            count(*) FILTER (WHERE n.estado_publicacion = 'programada')::int AS programada,
            count(*) FILTER (WHERE n.estado_publicacion = 'publicada')::int AS publicada,
            count(*) FILTER (WHERE n.estado_publicacion = 'despublicada')::int AS despublicada,
            count(*) FILTER (WHERE n.estado_publicacion = 'expirada')::int AS expirada
          FROM noticia n JOIN LATERAL (
            SELECT estado_trabajo, enviada_en FROM version_noticia
            WHERE id_noticia = n.id_noticia ${administrador ? Prisma.sql`AND estado_trabajo IN ('pendiente_aprobacion', 'cerrada')` : Prisma.empty} ORDER BY numero DESC LIMIT 1
          ) v ON true WHERE n.enviada_papelera_en IS NULL
            AND (v.enviada_en IS NOT NULL OR n.id_version_publica IS NOT NULL) ${equipo}
        `);
        const [conteo] = await tx.$queryRaw<{ total: number }[]>(
          Prisma.sql`SELECT count(*)::int AS total ${origen}`,
        );
        const ids = await tx.$queryRaw<{ id_noticia: string }[]>(
          Prisma.sql`SELECT n.id_noticia ${origen} ORDER BY n.actualizada_en ASC, n.id_noticia ASC LIMIT ${limite} OFFSET ${(pagina - 1) * limite}`,
        );
        const elementos = await tx.noticia.findMany({
          where: { id_noticia: { in: ids.map((n) => n.id_noticia) } },
          include: {
            ...(administrador ? DETALLE_ADMIN : DETALLE),
            editor: { select: { id_usuario: true, nombre_usuario: true } },
          },
          orderBy: [{ actualizada_en: 'asc' }, { id_noticia: 'asc' }],
        });
        return {
          pagina,
          limite,
          total: conteo.total,
          resumen,
          total_paginas: Math.ceil(conteo.total / limite),
          elementos,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async cargar(
    tx: Prisma.TransactionClient,
    id: string,
    actor?: string,
  ) {
    const cuenta = actor
      ? await tx.usuario.findFirst({
          where: { id_usuario: actor, activo: true },
          include: { rol: true },
        })
      : null;
    if (!cuenta || !['supervisor', 'superadmin'].includes(cuenta.rol.codigo))
      throw new ForbiddenException('La cuenta no puede supervisar.');
    const admin = cuenta.rol.codigo === 'superadmin';
    const noticia = await tx.noticia.findFirst({
      where: {
        id_noticia: id,
        ...alcanceVersionesSupervision(admin),
      },
      include: admin ? DETALLE_ADMIN : DETALLE,
    });
    if (noticia && actor) {
      const editor = await tx.usuario.findUnique({
        where: { id_usuario: noticia.id_usuario_editor },
      });
      if (
        !cuenta ||
        (cuenta.rol.codigo !== 'superadmin' && editor?.id_supervisor !== actor)
      )
        throw new NotFoundException(
          'La noticia no está disponible para tu equipo.',
        );
    } else if (!actor)
      throw new ForbiddenException('Se requiere una cuenta para supervisar.');
    if (!noticia)
      throw new NotFoundException(
        'La noticia no existe o no está disponible para supervisión.',
      );
    return noticia;
  }

  consultar(id: string, actor?: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const noticia = await this.cargar(tx, id, actor);
        const revisiones = await tx.revisionEditorial.findMany({
          where: { version: { id_noticia: id } },
          orderBy: [{ decidida_en: 'asc' }, { id_revision_editorial: 'asc' }],
          include: { supervisor: { select: { nombre_usuario: true } } },
        });
        const programaciones = await tx.programacionPublicacion.findMany({
          where: { id_noticia: id },
          orderBy: [
            { autorizada_en: 'desc' },
            { id_programacion_publicacion: 'desc' },
          ],
          take: 20,
          select: {
            id_programacion_publicacion: true,
            id_version_noticia: true,
            estado: true,
            publicacion_autorizada_en: true,
            retiro_autorizado_en: true,
            ejecutada_en: true,
            cerrada_en: true,
          },
        });
        return { ...noticia, revisiones, programaciones };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  historial(id: string, pagina: number, limite: number, actor?: string) {
    return this.prisma.$transaction(
      async (tx) => {
        await this.cargar(tx, id, actor);
        const cuenta = actor
          ? await tx.usuario.findUnique({
              where: { id_usuario: actor },
              include: { rol: true },
            })
          : null;
        const where: Prisma.EventoHistorialWhereInput = {
          id_noticia: id,
          ...(cuenta?.rol.codigo === 'superadmin'
            ? {
                OR: [
                  { id_version_noticia: null },
                  {
                    version: {
                      estado_trabajo: {
                        in: ['pendiente_aprobacion', 'cerrada'],
                      },
                    },
                  },
                ],
              }
            : {}),
        };
        const total = await tx.eventoHistorial.count({
          where,
        });
        const elementos = await tx.eventoHistorial.findMany({
          where,
          orderBy: [{ ocurrido_en: 'asc' }, { id_evento_historial: 'asc' }],
          take: limite,
          skip: (pagina - 1) * limite,
          select: {
            id_evento_historial: true,
            id_noticia: true,
            id_version_noticia: true,
            id_usuario_actor: true,
            accion: true,
            origen: true,
            motivo: true,
            detalle: true,
            ocurrido_en: true,
            actor: { select: { nombre_usuario: true } },
          },
        });
        return {
          pagina,
          limite,
          total,
          total_paginas: Math.ceil(total / limite),
          elementos,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private pendiente(n: NoticiaConVersion, id: string) {
    const v = n.versiones[0];
    if (
      !v ||
      v.id_version_noticia !== id.toLowerCase() ||
      v.estado_trabajo !== 'pendiente_aprobacion' ||
      !v.enviada_en ||
      n.id_version_publica === v.id_version_noticia
    )
      throw new ConflictException(
        'Solo se puede resolver la última versión enviada y pendiente de aprobación. Consulta de nuevo la noticia.',
      );
    return v;
  }

  resolver<T>(
    supervisor: string,
    id: string,
    operacion: (
      tx: Prisma.TransactionClient,
      n: NoticiaConVersion,
    ) => Promise<T>,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario = ${supervisor}::uuid OR id_usuario = (SELECT id_usuario_editor FROM noticia WHERE id_noticia = ${id}::uuid) ORDER BY id_usuario FOR UPDATE`;
        if (
          !(await tx.usuario.findFirst({
            where: {
              id_usuario: supervisor,
              activo: true,
              rol: { codigo: { in: ['supervisor', 'superadmin'] } },
            },
          }))
        )
          throw new ForbiddenException(
            'La cuenta no está habilitada para supervisar.',
          );
        // Comparte el bloqueo de noticia con guardados y envíos del Editor.
        await tx.$queryRaw`SELECT id_noticia FROM noticia WHERE id_noticia = ${id}::uuid AND enviada_papelera_en IS NULL FOR UPDATE`;
        const noticia = await this.cargar(tx, id, supervisor);
        if (noticia.enviada_papelera_en)
          throw new ConflictException(
            'Restaura la noticia antes de gestionar su publicación.',
          );
        return operacion(tx, noticia);
      },
      { timeout: 10000 },
    );
  }

  devolver(supervisor: string, id: string, datos: DevolverRevisionDto) {
    return this.resolver(supervisor, id, async (tx, noticia) => {
      const v = this.pendiente(noticia, datos.id_version_noticia),
        ahora = new Date();
      const revision = await tx.revisionEditorial.create({
        data: {
          id_version_noticia: v.id_version_noticia,
          id_usuario_supervisor: supervisor,
          decision: 'devuelta',
          observaciones: datos.observaciones,
          decidida_en: ahora,
          contenido_evaluado: JSON.parse(
            JSON.stringify(v),
          ) as Prisma.InputJsonValue,
        },
      });
      await tx.versionNoticia.update({
        where: { id_version_noticia: v.id_version_noticia },
        data: { estado_trabajo: 'devuelta', actualizada_en: ahora },
      });
      await tx.noticia.update({
        where: { id_noticia: id },
        data: { actualizada_en: ahora },
      });
      await tx.eventoHistorial.create({
        data: {
          id_noticia: id,
          id_version_noticia: v.id_version_noticia,
          id_usuario_actor: supervisor,
          origen: 'usuario',
          accion: 'noticia_devuelta',
          motivo: datos.observaciones,
          ocurrido_en: ahora,
          detalle: {
            id_revision_editorial: revision.id_revision_editorial,
            estado_anterior: 'pendiente_aprobacion',
            estado_nuevo: 'devuelta',
            estado_publicacion: noticia.estado_publicacion,
          },
        },
      });
      return {
        ...(await tx.noticia.findUniqueOrThrow({
          where: { id_noticia: id },
          include: DETALLE,
        })),
        revision,
      };
    });
  }

  private autorizacion(
    v: NoticiaConVersion['versiones'][number],
    datos: AprobarRevisionDto,
    ahora: Date,
  ) {
    const modalidad = datos.modalidad_autorizada;
    const publicacion =
      datos.publicacion_autorizada_en === undefined
        ? modalidad === 'programada'
          ? v.publicacion_propuesta_en
          : null
        : datos.publicacion_autorizada_en === null
          ? null
          : new Date(datos.publicacion_autorizada_en);
    const retiro =
      datos.retiro_autorizado_en === undefined
        ? v.retiro_propuesto_en
        : datos.retiro_autorizado_en === null
          ? null
          : new Date(datos.retiro_autorizado_en);
    const errores = erroresPropuesta(
      {
        modalidad_propuesta: modalidad,
        publicacion_propuesta_en: publicacion,
        retiro_propuesto_en: retiro,
      },
      ahora,
    );
    const destacar = datos.destacar ?? v.destacado_propuesto;
    if (destacar && datos.posicion_destacado === undefined)
      errores.push({
        campo: 'posicion_destacado',
        codigo: 'ORDEN_REQUERIDO',
        mensaje: 'Indica el orden del destacado; 1 es la prioridad más alta.',
      });
    if (!destacar && datos.posicion_destacado !== undefined)
      errores.push({
        campo: 'posicion_destacado',
        codigo: 'ORDEN_NO_APLICA',
        mensaje: 'El orden solo corresponde a una noticia destacada.',
      });
    if (errores.length)
      throw new BadRequestException({
        message: 'Revisa la modalidad y la vigencia que vas a autorizar.',
        errores,
      });
    return {
      modalidad,
      publicacion,
      retiro,
      destacar,
      posicion: datos.posicion_destacado ?? null,
    };
  }

  async aprobar(supervisor: string, id: string, datos: AprobarRevisionDto) {
    const previa = await this.cargar(this.prisma, id, supervisor);
    const v = this.pendiente(previa, datos.id_version_noticia);
    this.autorizacion(v, datos, new Date());
    // Verificar proveedores fuera de la transacción; revalidar identidad de la copia y catálogos dentro.
    const validacion = await this.noticias.validarVersion(
      previa,
      this.prisma,
      true,
    );
    if (validacion.errores.length)
      throw new BadRequestException({
        message: 'El contenido ya no cumple los requisitos para aprobar.',
        errores: validacion.errores,
      });
    return this.resolver(supervisor, id, async (tx, actual) => {
      if (
        actual.estado_publicacion === 'despublicada' &&
        !datos.confirmar_republicacion
      )
        throw new ConflictException(
          'Confirma explícitamente la republicación de esta noticia retirada.',
        );
      const version = this.pendiente(actual, datos.id_version_noticia);
      if (JSON.stringify(actual) !== JSON.stringify(previa))
        throw new ConflictException(
          'La noticia cambió durante la comprobación. Consúltala de nuevo.',
        );
      const ahora = new Date(),
        a = this.autorizacion(version, datos, ahora);
      const contenido = await this.noticias.validarVersion(actual, tx, false);
      if (contenido.errores.length)
        throw new BadRequestException({
          message: 'El contenido ya no cumple los requisitos para aprobar.',
          errores: contenido.errores,
        });
      if (
        await tx.programacionPublicacion.count({
          where: { id_noticia: id, estado: 'pendiente' },
        })
      )
        throw new ConflictException(
          'La noticia ya tiene una programación pendiente. Resuélvela antes de aprobar otra versión.',
        );
      const revision = await tx.revisionEditorial.create({
        data: {
          id_version_noticia: version.id_version_noticia,
          id_usuario_supervisor: supervisor,
          decision: 'aprobada',
          decidida_en: ahora,
          modalidad_autorizada: a.modalidad,
          publicacion_autorizada_en: a.publicacion ?? ahora,
          retiro_autorizado_en: a.retiro,
          contenido_evaluado: JSON.parse(
            JSON.stringify({
              ...version,
              autorizacion: {
                destacar: a.destacar,
                posicion_destacado: a.posicion,
              },
            }),
          ) as Prisma.InputJsonValue,
        },
      });
      await tx.versionNoticia.update({
        where: { id_version_noticia: version.id_version_noticia },
        data: { estado_trabajo: 'cerrada', actualizada_en: ahora },
      });
      if (a.modalidad === 'programada') {
        await tx.programacionPublicacion.create({
          data: {
            id_noticia: id,
            id_version_noticia: version.id_version_noticia,
            id_revision_editorial: revision.id_revision_editorial,
            id_usuario_supervisor: supervisor,
            publicacion_autorizada_en: a.publicacion!,
            retiro_autorizado_en: a.retiro,
            autorizada_en: ahora,
          },
        });
        await tx.noticia.update({
          where: { id_noticia: id },
          data: {
            actualizada_en: ahora,
            ...(actual.estado_publicacion === 'publicada'
              ? {}
              : { estado_publicacion: 'programada' }),
          },
        });
      } else {
        if (a.destacar) {
          // Serializa la asignación de las cinco posiciones activas del esquema.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(1110, 2)`;
          if (
            await tx.noticiaDestacada.findFirst({
              where: {
                posicion: a.posicion!,
                activo: true,
                id_noticia: { not: id },
              },
            })
          )
            throw new ConflictException(
              'La posición de destacado ya está ocupada. Elige otra posición.',
            );
        }
        await tx.noticia.update({
          where: { id_noticia: id },
          data: {
            estado_publicacion: 'publicada',
            id_version_publica: version.id_version_noticia,
            publicada_en:
              actual.estado_publicacion === 'publicada' &&
              (!actual.retiro_programado_en ||
                actual.retiro_programado_en > ahora) &&
              actual.id_version_publica
                ? (actual.publicada_en ?? ahora)
                : ahora,
            retiro_programado_en: a.retiro,
            actualizada_en: ahora,
          },
        });
        await tx.noticiaDestacada.updateMany({
          where: { id_noticia: id, activo: true },
          data: { activo: false, finalizada_en: ahora },
        });
        if (a.destacar)
          await tx.noticiaDestacada.create({
            data: {
              id_noticia: id,
              id_usuario_supervisor: supervisor,
              posicion: a.posicion!,
              confirmada_en: ahora,
            },
          });
      }
      await tx.eventoHistorial.create({
        data: {
          id_noticia: id,
          id_version_noticia: version.id_version_noticia,
          id_usuario_actor: supervisor,
          origen: 'usuario',
          accion: 'noticia_aprobada',
          ocurrido_en: ahora,
          detalle: {
            id_revision_editorial: revision.id_revision_editorial,
            estado_anterior: 'pendiente_aprobacion',
            estado_nuevo: 'cerrada',
            modalidad_autorizada: a.modalidad,
            publicacion_autorizada_en:
              revision.publicacion_autorizada_en!.toISOString(),
            retiro_autorizado_en: a.retiro?.toISOString() ?? null,
            destacar: a.destacar,
            posicion_destacado: a.posicion,
            videos_verificados: validacion.videos_verificados,
          },
        },
      });
      await tx.eventoHistorial.create({
        data: {
          id_noticia: id,
          id_version_noticia: version.id_version_noticia,
          id_usuario_actor: supervisor,
          origen: 'usuario',
          accion:
            a.modalidad === 'programada'
              ? 'publicacion_programada'
              : 'noticia_publicada',
          ocurrido_en: ahora,
          detalle: {
            id_revision_editorial: revision.id_revision_editorial,
            id_version_publica_anterior: actual.id_version_publica,
            estado_publicacion_anterior: actual.estado_publicacion,
            publicacion_autorizada_en:
              revision.publicacion_autorizada_en!.toISOString(),
          },
        },
      });
      return {
        ...(await tx.noticia.findUniqueOrThrow({
          where: { id_noticia: id },
          include: DETALLE,
        })),
        revision,
      };
    });
  }
}
