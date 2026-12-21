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
  NoticiasService,
  type NoticiaConVersion,
} from '../noticias/noticias.service';
import { erroresPropuesta } from '../noticias/propuesta-editorial';
import { alcanceVersionesSupervision, SupervisionService } from './supervision.service';
import {
  tiposSolicitud,
  type CrearSolicitudDto,
  type ListarSolicitudesDto,
  type ListarNotificacionesDto,
  type ResolverSolicitudDto,
} from './dto/solicitud.dto';

const resumenNoticia = {
  id_noticia: true,
  slug: true,
  estado_publicacion: true,
  enviada_papelera_en: true,
} satisfies Prisma.NoticiaSelect;

@Injectable()
export class SolicitudesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly noticias: NoticiasService,
    private readonly supervision: SupervisionService,
  ) {}

  private async cuenta(tx: Prisma.TransactionClient, id: string) {
    const usuario = await tx.usuario.findFirst({
      where: { id_usuario: id, activo: true },
      include: { rol: true },
    });
    if (
      !usuario ||
      !['editor', 'supervisor', 'superadmin'].includes(usuario.rol.codigo)
    )
      throw new ForbiddenException(
        'La cuenta no está habilitada para gestionar solicitudes.',
      );
    return usuario.rol.codigo;
  }

  async listar(actor: string, q: ListarSolicitudesDto, noticia?: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const rol = await this.cuenta(tx, actor);
        const alcance: Prisma.NoticiaWhereInput =
          rol === 'editor'
            ? { id_usuario_editor: actor }
            : rol === 'supervisor'
              ? { editor: { id_supervisor: actor } }
              : {};
        if (
          noticia &&
          !(await tx.noticia.findFirst({
            where: { id_noticia: noticia, ...alcance },
            select: { id_noticia: true },
          }))
        )
          throw new NotFoundException('La noticia no está disponible.');
        const where: Prisma.SolicitudEditorialWhereInput = {
          noticia: { ...alcance, ...(noticia ? { id_noticia: noticia } : {}) },
          estado: q.estado === 'resueltas' ? { not: 'pendiente' } : 'pendiente',
        };
        const pagina = Number(q.pagina ?? 1);
        const limite = Number(q.limite ?? 20);
        const total = await tx.solicitudEditorial.count({ where });
        const elementos = await tx.solicitudEditorial.findMany({
          where,
          skip: (pagina - 1) * limite,
          take: limite,
          orderBy: [
            { solicitada_en: 'desc' },
            { id_solicitud_editorial: 'desc' },
          ],
          include: {
            noticia: { select: resumenNoticia },
            version: { select: { titulo: true, numero: true } },
          },
        });
        return { elementos, pagina, total_paginas: Math.ceil(total / limite) };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async avisos(actor: string) {
    await this.cuenta(this.prisma, actor);
    return this.prisma.notificacion.findMany({
      where: {
        id_usuario_destinatario: actor,
        tipo: {
          in: [
            'solicitud_editorial_resuelta',
            'solicitud_editorial_cancelada',
            'destacado_programado_omitido',
          ],
        },
      },
      orderBy: [{ creada_en: 'desc' }, { id_notificacion: 'desc' }],
      take: 20,
      select: { id_notificacion: true, mensaje: true, creada_en: true },
    });
  }

  async contador(actor: string) {
    await this.cuenta(this.prisma, actor);
    return { no_leidas: await this.prisma.notificacion.count({
      where: { id_usuario_destinatario: actor, leida_en: null },
    }) };
  }

  async notificaciones(actor: string, q: ListarNotificacionesDto) {
    return this.prisma.$transaction(async (tx) => {
      const rol = await this.cuenta(tx, actor);
      const propias = { id_usuario_destinatario: actor };
      const where = { ...propias, ...(q.filtro === 'no_leidas' ? { leida_en: null } : {}) };
      const pagina = Number(q.pagina ?? 1);
      const limite = Number(q.limite ?? 20);
      const total = await tx.notificacion.count({ where });
      const no_leidas = await tx.notificacion.count({ where: { ...propias, leida_en: null } });
      const filas = await tx.notificacion.findMany({
        where, skip: (pagina - 1) * limite, take: limite,
        orderBy: [{ creada_en: 'desc' }, { id_notificacion: 'desc' }],
        select: {
          id_notificacion: true, tipo: true, mensaje: true, creada_en: true, leida_en: true,
          id_noticia: true,
        },
      });
      const ids = filas.flatMap(f => f.id_noticia ? [f.id_noticia] : []);
      const alcance: Prisma.NoticiaWhereInput = rol === 'editor'
        ? { id_usuario_editor: actor, enviada_papelera_en: null }
        : { ...alcanceVersionesSupervision(rol === 'superadmin'), ...(rol === 'supervisor' ? { editor: { id_supervisor: actor } } : {}) };
      const autorizadas = new Set((await tx.noticia.findMany({
        where: { id_noticia: { in: ids }, ...alcance },
        select: { id_noticia: true },
      })).map(n => n.id_noticia));
      const elementos = filas.map(({ id_noticia, ...aviso }) => {
        const permitido = id_noticia && autorizadas.has(id_noticia);
        return { ...aviso, href: permitido ? (rol === 'editor' ? '#noticia/' : '#revision/') + id_noticia : null };
      });
      return { elementos, pagina, total, total_paginas: Math.ceil(total / limite), no_leidas };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async marcar(actor: string, id?: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.cuenta(tx, actor);
      const propias = { id_usuario_destinatario: actor };
      const where = { ...propias, ...(id ? { id_notificacion: id } : {}) };
      if (id && !(await tx.notificacion.findFirst({ where, select: { id_notificacion: true } })))
        throw new NotFoundException('El aviso no está disponible.');
      const { count } = await tx.notificacion.updateMany({ where: { ...where, leida_en: null }, data: { leida_en: new Date() } });
      const no_leidas = await tx.notificacion.count({ where: { ...propias, leida_en: null } });
      return { actualizadas: count, no_leidas };
    });
  }

  private async programacion(tx: Prisma.TransactionClient, id: string) {
    return tx.programacionPublicacion.findFirst({
      where: { id_noticia: id, estado: 'pendiente' },
      include: { revision: true },
    });
  }

  private destino(
    n: NoticiaConVersion,
    tipo: string,
    p: Awaited<ReturnType<SolicitudesService['programacion']>>,
    ahora: Date,
  ) {
    const vigente =
      n.estado_publicacion === 'publicada' &&
      n.id_version_publica &&
      (!n.retiro_programado_en || n.retiro_programado_en > ahora);
    switch (tipo) {
      case 'modificacion':
        if (
          (vigente || n.estado_publicacion === 'despublicada') &&
          n.id_version_publica &&
          !p &&
          n.versiones[0]?.estado_trabajo === 'cerrada'
        )
          return n.id_version_publica;
        break;
      case 'retiro':
        if (vigente) return n.id_version_publica!;
        break;
      case 'suspension':
      case 'cancelacion_programacion':
        if (p && p.publicacion_autorizada_en > ahora)
          return p.id_version_noticia;
        break;
      case 'cambio_horario':
        if (p && p.publicacion_autorizada_en > ahora)
          return p.id_version_noticia;
        if (vigente && !p) return n.id_version_publica!;
        break;
      case 'republicacion':
        if (
          n.estado_publicacion === 'despublicada' &&
          n.id_version_publica &&
          !p
        )
          return n.id_version_publica;
        break;
    }
    throw new ConflictException(
      'El estado actual de la noticia no permite esta solicitud.',
    );
  }

  private fechas(
    tipo: string,
    publicacion: Date | null,
    retiro: Date | null,
    programada: boolean,
    ahora: Date,
  ) {
    if (!['republicacion', 'cambio_horario'].includes(tipo)) {
      if (publicacion || retiro)
        throw new BadRequestException(
          'Este tipo de solicitud no admite fechas.',
        );
      return;
    }
    const presupuesto = {
      modalidad_propuesta: programada ? 'programada' : 'inmediata',
      publicacion_propuesta_en: publicacion,
      retiro_propuesto_en: retiro,
    };
    const errores = erroresPropuesta(presupuesto, ahora);
    if (errores.length)
      throw new BadRequestException({
        message: 'Revisa las fechas de la solicitud.',
        errores,
      });
  }

  async opciones(editor: string, id: string) {
    const n = await this.prisma.noticia.findFirst({
      where: {
        id_noticia: id,
        id_usuario_editor: editor,
        enviada_papelera_en: null,
      },
      include: DETALLE,
    });
    if (!n) throw new NotFoundException('La noticia no está disponible.');
    const p = await this.programacion(this.prisma, id);
    const ahora = new Date();
    const tipos = tiposSolicitud.filter((tipo) => {
      try {
        this.destino(n, tipo, p, ahora);
        return true;
      } catch (error) {
        if (error instanceof ConflictException) return false;
        throw error;
      }
    });
    return { tipos, programada: !!p };
  }

  crear(editor: string, id: string, datos: CrearSolicitudDto) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario = ${editor}::uuid FOR UPDATE`;
      if ((await this.cuenta(tx, editor)) !== 'editor')
        throw new ForbiddenException('Solo el Editor puede solicitar cambios.');
      await tx.$queryRaw`SELECT id_noticia FROM noticia WHERE id_noticia = ${id}::uuid AND id_usuario_editor = ${editor}::uuid FOR UPDATE`;
      const n = await tx.noticia.findFirst({
        where: {
          id_noticia: id,
          id_usuario_editor: editor,
          enviada_papelera_en: null,
        },
        include: DETALLE,
      });
      if (!n) throw new NotFoundException('La noticia no está disponible.');
      if (
        await tx.solicitudEditorial.count({
          where: { id_noticia: id, estado: 'pendiente' },
        })
      )
        throw new ConflictException(
          'Ya hay una solicitud pendiente para esta noticia.',
        );
      const p = await this.programacion(tx, id);
      const ahora = new Date();
      const version = this.destino(n, datos.tipo, p, ahora);
      const publicacion = datos.publicacion_propuesta_en
        ? new Date(datos.publicacion_propuesta_en)
        : null;
      const retiro = datos.retiro_propuesto_en
        ? new Date(datos.retiro_propuesto_en)
        : null;
      this.fechas(
        datos.tipo,
        publicacion,
        retiro,
        datos.tipo === 'cambio_horario' ? !!p : !!publicacion,
        ahora,
      );
      const solicitud = await tx.solicitudEditorial.create({
        data: {
          id_noticia: id,
          id_version_noticia: version,
          id_usuario_solicitante: editor,
          tipo: datos.tipo,
          motivo: datos.motivo,
          solicitada_en: ahora,
          publicacion_propuesta_en: publicacion,
          retiro_propuesto_en: retiro,
        },
      });
      await tx.eventoHistorial.create({
        data: {
          id_noticia: id,
          id_version_noticia: version,
          id_usuario_actor: editor,
          origen: 'usuario',
          accion: 'solicitud_editorial_creada',
          motivo: datos.motivo,
          elemento_tipo: 'solicitud_editorial',
          id_elemento: solicitud.id_solicitud_editorial,
          detalle: { tipo: datos.tipo },
        },
      });
      return solicitud;
    });
  }

  async resolver(actor: string, id: string, datos: ResolverSolicitudDto) {
    const referencia = await this.prisma.solicitudEditorial.findUnique({
      where: { id_solicitud_editorial: id },
      select: { id_noticia: true },
    });
    if (!referencia) throw new NotFoundException('La solicitud no existe.');
    return this.supervision.resolver(
      actor,
      referencia.id_noticia,
      async (tx, noticia) => {
        // Cargar la última versión real. La vista del Superadmin omite borradores ajenos.
        const n = await tx.noticia.findUniqueOrThrow({
          where: { id_noticia: noticia.id_noticia },
          include: DETALLE,
        });
        const s = await tx.solicitudEditorial.findUniqueOrThrow({
          where: { id_solicitud_editorial: id },
        });
        if (s.estado !== 'pendiente')
          throw new ConflictException('La solicitud ya se resolvió.');
        const ahora = new Date();
        const efecto =
          datos.estado === 'aprobada'
            ? await this.aplicar(tx, n, s, actor, ahora)
            : {};
        const resuelta = await tx.solicitudEditorial.update({
          where: { id_solicitud_editorial: id },
          data: { ...datos, id_usuario_supervisor: actor, cerrada_en: ahora },
        });
        await tx.eventoHistorial.create({
          data: {
            id_noticia: n.id_noticia,
            id_version_noticia: s.id_version_noticia,
            id_usuario_actor: actor,
            origen: 'usuario',
            accion: 'solicitud_editorial_resuelta',
            motivo: datos.resolucion,
            elemento_tipo: 'solicitud_editorial',
            id_elemento: id,
            detalle: { tipo: s.tipo, estado: datos.estado, ...efecto },
          },
        });
        await tx.notificacion.create({
          data: {
            id_usuario_destinatario: s.id_usuario_solicitante,
            id_noticia: n.id_noticia,
            id_solicitud_editorial: id,
            tipo: 'solicitud_editorial_resuelta',
            mensaje: `Tu solicitud editorial fue ${datos.estado}. ${datos.resolucion}`,
          },
        });
        return resuelta;
      },
    );
  }

  private async aplicar(
    tx: Prisma.TransactionClient,
    n: NoticiaConVersion,
    s: Prisma.SolicitudEditorialGetPayload<object>,
    actor: string,
    ahora: Date,
  ): Promise<Prisma.InputJsonObject> {
    const id_noticia = n.id_noticia;
    const p = await this.programacion(tx, id_noticia);
    const version = this.destino(n, s.tipo, p, ahora);
    if (
      version !== s.id_version_noticia ||
      (p && p.autorizada_en > s.solicitada_en)
    )
      throw new ConflictException(
        'La versión o programación cambió después de la solicitud. Recházala y pide una nueva.',
      );
    const publicacion = s.publicacion_propuesta_en;
    const retiro = s.retiro_propuesto_en;
    this.fechas(
      s.tipo,
      publicacion,
      retiro,
      s.tipo === 'cambio_horario' ? !!p : !!publicacion,
      ahora,
    );

    if (s.tipo === 'retiro') {
      await this.supervision.retirarEnTransaccion(tx, n, actor, {
        id_version_publica: version,
        motivo: s.motivo,
      });
      return { estado_publicacion: 'despublicada' };
    }
    if (
      s.tipo === 'modificacion' ||
      s.tipo === 'suspension' ||
      s.tipo === 'cancelacion_programacion'
    ) {
      const ultima = n.versiones[0];
      if (
        ultima?.estado_trabajo !== 'cerrada' ||
        (p && ultima.id_version_noticia !== version)
      )
        throw new ConflictException(
          'Ya existe una versión de trabajo más reciente.',
        );
      await this.noticias.exigirCupoBorrador(tx, n.id_usuario_editor);
      const origen = await tx.versionNoticia.findUniqueOrThrow({
        where: { id_version_noticia: version },
        include: DETALLE.versiones.include,
      });
      const borrador = await this.noticias.copiarComoBorrador(
        tx,
        n,
        origen,
        ultima.numero + 1,
      );
      if (p)
        await tx.programacionPublicacion.update({
          where: { id_programacion_publicacion: p.id_programacion_publicacion },
          data: {
            estado: s.tipo === 'suspension' ? 'suspendida' : 'cancelada',
            cerrada_en: ahora,
          },
        });
      await tx.noticia.update({
        where: { id_noticia },
        data: {
          actualizada_en: ahora,
          ...(n.estado_publicacion === 'programada'
            ? {
                estado_publicacion: n.id_version_publica
                  ? 'despublicada'
                  : 'sin_publicar',
              }
            : {}),
        },
      });
      return {
        id_version_borrador: borrador.id_version_noticia,
        id_programacion_anterior: p?.id_programacion_publicacion ?? null,
      };
    }
    if (s.tipo === 'cambio_horario' && !p) {
      await tx.noticia.update({
        where: { id_noticia },
        data: { retiro_programado_en: retiro },
      });
      return {
        retiro_anterior: n.retiro_programado_en?.toISOString() ?? null,
        retiro_autorizado_en: retiro?.toISOString() ?? null,
      };
    }

    const origen = await tx.versionNoticia.findUniqueOrThrow({
      where: { id_version_noticia: version },
      include: DETALLE.versiones.include,
    });
    if (!p) {
      // Para republicar se vuelve a comprobar el contenido conservado. La vigencia se valida por separado.
      const validacion = await this.noticias.validarVersion(
        {
          ...n,
          versiones: [
            {
              ...origen,
              modalidad_propuesta: publicacion ? 'programada' : 'inmediata',
              publicacion_propuesta_en: publicacion,
              retiro_propuesto_en: retiro,
            },
          ],
        },
        tx,
        false,
      );
      if (validacion.errores.length)
        throw new BadRequestException({
          message:
            'La versión conservada requiere correcciones antes de republicarla.',
          errores: validacion.errores,
        });
    }
    const revision = await tx.revisionEditorial.create({
      data: {
        id_version_noticia: version,
        id_usuario_supervisor: actor,
        decision: 'aprobada',
        modalidad_autorizada: publicacion ? 'programada' : 'inmediata',
        decidida_en: ahora,
        publicacion_autorizada_en: publicacion ?? ahora,
        retiro_autorizado_en: retiro,
        contenido_evaluado: p
          ? (p.revision.contenido_evaluado ?? Prisma.JsonNull)
          : (JSON.parse(
              JSON.stringify({
                ...origen,
                autorizacion: { destacar: false, posicion_destacado: null },
              }),
            ) as Prisma.InputJsonValue),
      },
    });
    if (p)
      await tx.programacionPublicacion.update({
        where: { id_programacion_publicacion: p.id_programacion_publicacion },
        data: { estado: 'cancelada', cerrada_en: ahora },
      });
    if (publicacion)
      await tx.programacionPublicacion.create({
        data: {
          id_noticia,
          id_version_noticia: version,
          id_revision_editorial: revision.id_revision_editorial,
          id_usuario_supervisor: actor,
          publicacion_autorizada_en: publicacion,
          retiro_autorizado_en: retiro,
        },
      });
    if (s.tipo === 'republicacion')
      await tx.noticia.update({
        where: { id_noticia },
        data: publicacion
          ? { estado_publicacion: 'programada' }
          : {
              estado_publicacion: 'publicada',
              publicada_en: ahora,
              retiro_programado_en: retiro,
            },
      });
    await tx.eventoHistorial.create({
      data: {
        id_noticia,
        id_version_noticia: version,
        id_usuario_actor: actor,
        origen: 'usuario',
        accion: publicacion ? 'publicacion_programada' : 'noticia_republicada',
        motivo: s.motivo,
        detalle: { id_revision_editorial: revision.id_revision_editorial },
      },
    });
    return {
      id_revision_editorial: revision.id_revision_editorial,
      id_programacion_anterior: p?.id_programacion_publicacion ?? null,
      publicacion_autorizada_en: (publicacion ?? ahora).toISOString(),
      retiro_autorizado_en: retiro?.toISOString() ?? null,
    };
  }
}
