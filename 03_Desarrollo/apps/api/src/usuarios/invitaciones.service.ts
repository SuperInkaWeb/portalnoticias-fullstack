import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../base-datos/prisma.service';
import type { Prisma } from '../generado/prisma/client';
import {
  AltaIdentidadNoIniciada,
  Auth0AdministracionService,
} from './auth0-administracion.service';
import {
  InvitarUsuarioDto,
  ListarUsuariosDto,
  ModificarInvitacionDto,
  RecuperarCorreoDto,
} from './usuarios.dto';

@Injectable()
export class InvitacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth0: Auth0AdministracionService,
  ) {}

  configuracion() {
    return this.auth0.configuracion();
  }

  async listar(query: ListarUsuariosDto) {
    const pagina = Number(query.pagina ?? 1),
      limite = Number(query.limite ?? 10);
    const ahora = new Date();
    const activadas: Prisma.UsuarioWhereInput = { OR: [{ invitacion: null }, { invitacion: { estado: 'activada' } }] };
    const estados: Record<string, Prisma.UsuarioWhereInput> = {
      activos: { activo: true, ...activadas },
      desactivados: { activo: false, ...activadas },
      pendientes: { OR: [{ invitacion: { estado: { in: ['pendiente', 'preparando'] } } }, { invitacion: { estado: 'enviada', OR: [{ vence_en: null }, { vence_en: { gt: ahora } }] } }] },
      vencidas: { invitacion: { estado: 'enviada', vence_en: { lte: ahora } } },
      fallidas: { invitacion: { estado: 'error' } },
      canceladas: { invitacion: { estado: 'cancelada' } },
    };
    const where: Prisma.UsuarioWhereInput = { AND: [
      ...(query.buscar ? [{ OR: [
            { nombre_usuario: { contains: query.buscar, mode: 'insensitive' } },
            { correo: { contains: query.buscar, mode: 'insensitive' } },
          ] } as Prisma.UsuarioWhereInput] : []),
      ...(query.perfil ? [{ rol: { codigo: query.perfil } }] : []),
      ...(query.acceso ? [estados[query.acceso]] : []),
    ] };
    const [total, elementos] = await this.prisma.$transaction([
      this.prisma.usuario.count({ where }),
      this.prisma.usuario.findMany({
        where,
        orderBy: [{ nombre_usuario: 'asc' }, { id_usuario: 'asc' }],
        skip: (pagina - 1) * limite,
        take: limite,
        select: {
          id_usuario: true,
          nombre_usuario: true,
          id_supervisor: true,
          supervisor_asignado: { select: { nombre_usuario: true } },
          correo: true,
          activo: true,
          rol: { select: { codigo: true } },
          invitacion: {
            select: {
              estado: true,
              intentos: true,
              enviada_en: true,
              vence_en: true,
              activada_en: true,
              ultimo_error: true,
            },
          },
        },
      }),
    ]);
    const pendientes = elementos
      .filter((u) => u.invitacion && u.invitacion.estado !== 'activada')
      .map((u) => u.id_usuario);
    const recuperadas = pendientes.length
      ? await this.prisma.eventoHistorial.findMany({
          where: {
            accion: 'recuperacion_correo_autorizada',
            id_elemento: { in: pendientes },
          },
          select: { id_elemento: true },
        })
      : [];
    return {
      pagina,
      total,
      total_paginas: Math.ceil(total / limite),
      elementos: elementos.map((u) => {
        if (!u.invitacion) return u;
        const { ultimo_error, ...invitacion } = u.invitacion;
        return {
          ...u,
          invitacion: {
            ...invitacion,
            cancelacion_pendiente: ultimo_error === 'cancelacion_no_completada',
            recuperacion_previa: recuperadas.some(
              (e) => e.id_elemento === u.id_usuario,
            ),
          },
        };
      }),
    };
  }

  private async bloquear(
    tx: Prisma.TransactionClient,
    actor: string,
    usuario?: string,
    supervisor?: string | null,
  ) {
    await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario = ${actor}::uuid OR id_usuario = ${usuario ?? actor}::uuid OR id_usuario = ${supervisor ?? null}::uuid ORDER BY id_usuario FOR UPDATE`;
    if (
      !(await tx.usuario.findFirst({
        where: {
          id_usuario: actor,
          activo: true,
          rol: { codigo: 'superadmin' },
        },
      }))
    )
      throw new ForbiddenException('Tu cuenta no puede gestionar usuarios.');
  }

  async invitar(actor: string, dto: InvitarUsuarioDto) {
    if (!this.configuracion().disponible)
      throw new ServiceUnavailableException(
        'Falta configurar el alta con Auth0. No se ha creado ninguna cuenta.',
      );
    const id = await this.prisma.$transaction(
      async (tx) => {
        await this.bloquear(tx, actor);
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(2201, hashtext(${dto.correo}))::text`;
        if (
          (await tx.usuario.findFirst({
            where: { correo: { equals: dto.correo, mode: 'insensitive' } },
          })) ||
          (await tx.invitacionUsuario.findFirst({
            where: {
              correo_anterior_pendiente: {
                equals: dto.correo,
                mode: 'insensitive',
              },
            },
          }))
        )
          throw new ConflictException(
            'Ese correo ya está registrado. Consulta su cuenta antes de continuar.',
          );
        await this.auth0.comprobarCorreoDisponibleEnConexion(dto.correo);
        const rol = await tx.rol.findUnique({ where: { codigo: dto.rol } });
        if (!rol) throw new ConflictException('El perfil no está disponible.');
        const usuario = await tx.usuario.create({
          data: {
            nombre_usuario: dto.nombre_usuario,
            correo: dto.correo,
            id_rol: rol.id_rol,
            activo: false,
          },
        });
        await tx.invitacionUsuario.create({
          data: { id_usuario: usuario.id_usuario, id_usuario_admin: actor },
        });
        await tx.eventoHistorial.create({
          data: {
            id_usuario_actor: actor,
            origen: 'usuario',
            accion: 'invitacion_creada',
            elemento_tipo: 'usuario',
            id_elemento: usuario.id_usuario,
          },
        });
        return usuario.id_usuario;
      },
      { timeout: 30000 },
    );
    return this.reenviar(actor, id);
  }

  private comprobarSinOperacion(
    invitacion: { estado: string; procesando_hasta: Date | null } | null,
  ) {
    if (
      invitacion?.procesando_hasta &&
      invitacion.procesando_hasta > new Date()
    )
      throw new ConflictException(
        'La invitación se está procesando. Espera a que termine.',
      );
  }

  private async reemplazarCorreo(
    tx: Prisma.TransactionClient,
    actor: string,
    id: string,
    correoAnterior: string | null,
    correo: string,
    referencia?: string,
  ) {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(2201, hashtext(${correo}))::text`;
    if (
      (await tx.usuario.findFirst({
        where: {
          id_usuario: { not: id },
          correo: { equals: correo, mode: 'insensitive' },
        },
      })) ||
      (await tx.invitacionUsuario.findFirst({
        where: {
          correo_anterior_pendiente: { equals: correo, mode: 'insensitive' },
        },
      }))
    )
      throw new ConflictException('Ese correo ya está registrado.');
    await this.auth0.comprobarCorreoDisponibleEnConexion(correo);
    await tx.identidadAcceso.updateMany({
      where: { id_usuario: id },
      data: { activa: false },
    });
    await tx.sesionUsuario.updateMany({
      where: { id_usuario: id, revocada_en: null },
      data: { revocada_en: new Date(), motivo_revocacion: 'correo_modificado' },
    });
    await tx.usuario.update({
      where: { id_usuario: id },
      data: { correo, activo: false },
    });
    const datos = {
      estado: 'pendiente',
      id_operacion: null,
      procesando_hasta: null,
      enviada_en: null,
      vence_en: null,
      activada_en: null,
      ultimo_error: null,
      correo_anterior_pendiente: correoAnterior,
      requiere_correo_exacto: true,
      id_usuario_admin: actor,
    };
    await tx.invitacionUsuario.upsert({
      where: { id_usuario: id },
      update: datos,
      create: { id_usuario: id, ...datos },
    });
    await tx.eventoHistorial.create({
      data: {
        id_usuario_actor: actor,
        origen: 'usuario',
        accion: referencia
          ? 'recuperacion_correo_autorizada'
          : 'correo_invitacion_modificado',
        elemento_tipo: 'usuario',
        id_elemento: id,
        detalle: { referencia_verificacion: referencia ?? null },
      },
    });
  }

  async modificarPendiente(
    actor: string,
    id: string,
    dto: ModificarInvitacionDto,
  ) {
    const reenviar = await this.prisma.$transaction(
      async (tx) => {
        await this.bloquear(tx, actor, id, dto.id_supervisor);
        const u = await tx.usuario.findUnique({
          where: { id_usuario: id },
          include: { invitacion: true, rol: true },
        });
        if (
          !u?.invitacion ||
          ['activada', 'cancelada'].includes(u.invitacion.estado)
        )
          throw new ConflictException(
            'Solo se modifican invitaciones pendientes, vencidas o fallidas.',
          );
        this.comprobarSinOperacion(u.invitacion);
        const supervisor =
          dto.id_supervisor === undefined ? u.id_supervisor : dto.id_supervisor;
        if (u.rol.codigo === 'editor' && u.id_supervisor && !supervisor)
          throw new ConflictException(
            'El Editor conserva su Supervisor o se reasigna a otro activo.',
          );
        if (
          supervisor &&
          (u.rol.codigo !== 'editor' ||
            !(await tx.usuario.findFirst({
              where: {
                id_usuario: supervisor,
                activo: true,
                rol: { codigo: 'supervisor' },
              },
            })))
        )
          throw new ConflictException(
            'Selecciona un Supervisor activo para el Editor.',
          );
        const cambioCorreo = u.correo?.toLowerCase() !== dto.correo;
        if (
          (cambioCorreo || u.nombre_usuario !== dto.nombre_usuario) &&
          (await tx.eventoHistorial.findFirst({
            where: {
              accion: 'recuperacion_correo_autorizada',
              id_elemento: id,
            },
          }))
        )
          throw new ConflictException(
            'La cuenta ya estuvo activada. Canaliza el cambio de nombre o cancela esta recuperación y verifica nuevamente la identidad para cambiar el correo.',
          );
        if (cambioCorreo) {
          if (u.invitacion.correo_anterior_pendiente)
            throw new ConflictException(
              'Completa el retiro de la identidad anterior mediante Reintentar envío.',
            );
          await this.reemplazarCorreo(tx, actor, id, u.correo, dto.correo);
        }
        await tx.usuario.update({
          where: { id_usuario: id },
          data: {
            nombre_usuario: dto.nombre_usuario,
            id_supervisor: supervisor,
          },
        });
        await tx.eventoHistorial.create({
          data: {
            id_usuario_actor: actor,
            origen: 'usuario',
            accion: 'invitacion_modificada',
            elemento_tipo: 'usuario',
            id_elemento: id,
          },
        });
        return cambioCorreo;
      },
      { timeout: 30000 },
    );
    if (reenviar) return this.reenviar(actor, id);
    return { id_usuario: id, mensaje: 'Datos de la invitación actualizados.' };
  }

  async recuperarCorreo(actor: string, id: string, dto: RecuperarCorreoDto) {
    if (dto.identidad_comprobada !== true || !dto.referencia?.trim())
      throw new ConflictException('Registra la comprobación de identidad.');
    await this.prisma.$transaction(
      async (tx) => {
        await this.bloquear(tx, actor, id);
        const u = await tx.usuario.findUnique({
          where: { id_usuario: id },
          include: { invitacion: true, rol: true, identidades: true },
        });
        const recuperacionCancelada =
          u?.invitacion?.estado === 'cancelada' &&
          (await tx.eventoHistorial.findFirst({
            where: {
              accion: 'recuperacion_correo_autorizada',
              id_elemento: id,
            },
          }));
        if (
          !u ||
          (!recuperacionCancelada &&
            (!u.identidades.some((i) => i.activa) ||
              (u.invitacion && u.invitacion.estado !== 'activada')))
        )
          throw new ConflictException(
            'Solo se recupera una cuenta previamente activada.',
          );
        if (
          u.invitacion?.correo_anterior_pendiente ||
          u.invitacion?.ultimo_error === 'cancelacion_no_completada'
        )
          throw new ConflictException(
            'Completa primero el retiro de la identidad anterior.',
          );
        if (
          id === actor ||
          (u.rol.codigo === 'superadmin' &&
            u.activo &&
            (await tx.usuario.count({
              where: { activo: true, rol: { codigo: 'superadmin' } },
            })) <= 1)
        )
          throw new ConflictException(
            'La recuperación de este Superadministrador exige otro administrador activo.',
          );
        if (u.correo?.toLowerCase() === dto.correo)
          throw new ConflictException(
            'Indica un correo nuevo. La contraseña se recupera mediante Auth0.',
          );
        await this.reemplazarCorreo(
          tx,
          actor,
          id,
          u.correo,
          dto.correo,
          dto.referencia,
        );
      },
      { timeout: 30000 },
    );
    return this.reenviar(actor, id);
  }

  async cancelar(actor: string, id: string) {
    const correos = await this.prisma.$transaction(async (tx) => {
      await this.bloquear(tx, actor, id);
      const u = await tx.usuario.findUnique({
        where: { id_usuario: id },
        include: { invitacion: true },
      });
      if (!u?.invitacion || u.invitacion.estado === 'activada')
        throw new ConflictException(
          'No hay una invitación pendiente que cancelar.',
        );
      this.comprobarSinOperacion(u.invitacion);
      await tx.usuario.update({
        where: { id_usuario: id },
        data: { activo: false },
      });
      await tx.identidadAcceso.updateMany({
        where: { id_usuario: id },
        data: { activa: false },
      });
      await tx.sesionUsuario.updateMany({
        where: { id_usuario: id, revocada_en: null },
        data: {
          revocada_en: new Date(),
          motivo_revocacion: 'invitacion_cancelada',
        },
      });
      await tx.invitacionUsuario.update({
        where: { id_usuario: id },
        data: {
          estado: 'cancelada',
          id_operacion: null,
          procesando_hasta: null,
          vence_en: null,
          ultimo_error: 'cancelacion_no_completada',
        },
      });
      if (u.invitacion.estado !== 'cancelada')
        await tx.eventoHistorial.create({
          data: {
            id_usuario_actor: actor,
            origen: 'usuario',
            accion: 'invitacion_cancelada',
            elemento_tipo: 'usuario',
            id_elemento: id,
            ...(u.invitacion.id_operacion || u.invitacion.estado === 'preparando'
              ? { detalle: { aprovisionamiento_incierto: true } }
              : {}),
          },
        });
      return [
        ...new Set(
          [u.correo, u.invitacion.correo_anterior_pendiente].filter(
            (v): v is string => !!v,
          ),
        ),
      ];
    });
    try {
      for (const correo of correos) await this.auth0.retirarCorreo(id, correo);
      await this.prisma.invitacionUsuario.updateMany({
        where: { id_usuario: id, estado: 'cancelada' },
        data: { correo_anterior_pendiente: null, ultimo_error: null },
      });
    } catch {
      await this.prisma.invitacionUsuario.updateMany({
        where: { id_usuario: id, estado: 'cancelada' },
        data: { ultimo_error: 'cancelacion_no_completada' },
      });
      throw new ServiceUnavailableException(
        'Acceso al portal cancelado. Reintenta la cancelación para completar el bloqueo en Auth0.',
      );
    }
    return {
      id_usuario: id,
      mensaje: 'Invitación cancelada; el acceso anterior queda revocado.',
    };
  }

  private async comprobarEliminable(tx: Prisma.TransactionClient, actor: string, id: string) {
      await this.bloquear(tx, actor, id);
      const u = await tx.usuario.findUnique({ where: { id_usuario: id }, include: { rol: true, invitacion: true, identidades: true, cuota_multimedia: { include: { periodos: true } }, _count: true } });
      if (!u?.invitacion || u.invitacion.estado !== 'cancelada' || !u.correo || u.activo || !['editor','supervisor'].includes(u.rol.codigo))
        throw new ConflictException('Solo se puede eliminar una invitación inicial cancelada.');
      this.comprobarSinOperacion(u.invitacion);
      if (u.invitacion.activada_en || u.invitacion.correo_anterior_pendiente || u.invitacion.ultimo_error === 'cancelacion_no_completada' || u.identidades.some(i => i.activa))
        throw new ConflictException('La identidad anterior debe estar retirada y la invitación nunca haber sido activada.');
      const dependencias = Object.entries(u._count).some(([nombre, cantidad]) => nombre !== 'identidades' && cantidad > 0);
      const eventos = await tx.eventoHistorial.findMany({ where: { id_elemento: id }, select: { accion: true, detalle: true } });
      const administrativos = new Set(['invitacion_creada','invitacion_enviada','invitacion_modificada','correo_invitacion_modificado','invitacion_cancelada','usuario_desactivado','supervisor_editor_asignado','perfil_usuario_modificado','invitacion_aprovisionamiento']);
      const solicitud = await tx.eventoHistorial.findFirst({ where: { accion: { in: ['solicitud_dato_usuario','solicitud_dato_resuelta'] }, detalle: { path: ['usuario'], equals: id } } });
      const cuotaConActividad = u.cuota_multimedia && (u.cuota_multimedia.limite_bytes !== 100000000n || u.cuota_multimedia.periodos.some(p => p.consumo_bytes !== 0n || p.reservado_bytes !== 0n));
      if (dependencias || cuotaConActividad || solicitud || eventos.some(e => !administrativos.has(e.accion)))
        throw new ConflictException('La cuenta tiene actividad previa, recuperación o dependencias que deben conservarse.');
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(2201, hashtext(${u.correo.toLowerCase()}))::text`;
      return { u, invitacion: u.invitacion, correo: u.correo, eventos };
  }

  private async retirarRegistroLocal(tx: Prisma.TransactionClient, id: string) {
    await tx.identidadAcceso.deleteMany({ where: { id_usuario: id } });
    await tx.invitacionUsuario.delete({ where: { id_usuario: id } });
    await tx.usuario.delete({ where: { id_usuario: id } });
  }

  async eliminar(actor: string, id: string, confirmacion: string) {
    if (confirmacion !== 'ELIMINAR INVITACIÓN') throw new ConflictException('Confirma explícitamente la eliminación de la invitación.');
    return this.prisma.$transaction(async tx => {
      const { u, correo } = await this.comprobarEliminable(tx, actor, id);
      await this.auth0.eliminarIdentidadesInvitacion(id, correo, u.identidades);
      await this.retirarRegistroLocal(tx, id);
      await tx.eventoHistorial.create({ data: { id_usuario_actor: actor, origen: 'usuario', accion: 'invitacion_eliminada', elemento_tipo: 'usuario', id_elemento: id } });
      return { mensaje: 'Invitación eliminada. El correo puede utilizarse nuevamente.' };
    }, { timeout: 120000 });
  }

  private comprobarEvidenciaAprovisionamiento(
    intentos: number,
    identidades: string[],
    eventos: { accion: string; detalle: Prisma.JsonValue }[],
  ) {
    const iniciadas = new Set<string>();
    const resueltas = new Set<string>();
    let enviosHistoricos = 0;
    const incierto = () => new ConflictException(
      'El aprovisionamiento externo tiene intentos sin evidencia concluyente. Se requiere conciliación manual antes de eliminar solo en SUPERINKA.',
    );
    for (const evento of eventos) {
      const detalle = evento.detalle && typeof evento.detalle === 'object' && !Array.isArray(evento.detalle)
        ? evento.detalle : null;
      if (evento.accion === 'invitacion_enviada' && !detalle?.aprovisionamiento_operacion) {
        enviosHistoricos++;
      }
      if (evento.accion !== 'invitacion_aprovisionamiento') continue;
      const operacion = detalle?.operacion;
      const resultado = detalle?.resultado;
      if (typeof operacion !== 'string' || !operacion) throw incierto();
      if (resultado === 'iniciado') {
        if (iniciadas.has(operacion)) throw incierto();
        iniciadas.add(operacion);
      } else if (
        resultado === 'sin_creacion' ||
        (resultado === 'vinculado' &&
          typeof detalle?.id_identidad_acceso === 'string' &&
          identidades.includes(detalle.id_identidad_acceso))
      ) {
        if (resueltas.has(operacion)) throw incierto();
        resueltas.add(operacion);
      } else {
        throw incierto();
      }
    }
    // Para invitaciones anteriores a este registro, un envío concluido y una
    // identidad local comprobable acreditan ese intento. Los demás son inciertos.
    if (
      (enviosHistoricos > 0 && identidades.length === 0) ||
      iniciadas.size + enviosHistoricos !== intentos ||
      resueltas.size !== iniciadas.size ||
      [...iniciadas].some(operacion => !resueltas.has(operacion))
    ) throw incierto();
  }

  async eliminarLocal(actor: string, id: string, confirmacion: string) {
    if (confirmacion !== 'ELIMINAR SOLO EN SUPERINKA')
      throw new ConflictException('Confirma explícitamente la eliminación solo en SUPERINKA.');
    return this.prisma.$transaction(async tx => {
      const { u, invitacion, correo, eventos } = await this.comprobarEliminable(tx, actor, id);
      if (u.id_supervisor)
        throw new ConflictException('La invitación tiene un Supervisor asignado y debe conservarse.');
      if (invitacion.id_operacion || invitacion.procesando_hasta || invitacion.ultimo_error ||
          eventos.some(e => e.detalle && typeof e.detalle === 'object' && !Array.isArray(e.detalle) && e.detalle.aprovisionamiento_incierto === true))
        throw new ConflictException('El aprovisionamiento externo de la invitación es incierto. Requiere revisión manual.');
      const cambiosCorreo = eventos.filter(e => e.accion === 'correo_invitacion_modificado').length;
      if (cambiosCorreo > u.identidades.length)
        throw new ConflictException('No se puede comprobar el aprovisionamiento de todos los correos anteriores. Requiere revisión manual.');
      this.comprobarEvidenciaAprovisionamiento(
        invitacion.intentos,
        u.identidades.map(i => i.id_identidad_acceso),
        eventos,
      );

      let correoAjeno: boolean | null = null;
      if (invitacion.intentos > 0 || u.identidades.length) {
        ({ correoAjeno } = await this.auth0.comprobarAprovisionamientoLocal(id, correo, u.identidades));
      }
      await this.retirarRegistroLocal(tx, id);
      await tx.eventoHistorial.create({ data: {
        id_usuario_actor: actor,
        origen: 'usuario',
        accion: 'invitacion_eliminada_solo_superinka',
        elemento_tipo: 'usuario',
        id_elemento: id,
        detalle: {
          id_invitacion: invitacion.id_invitacion_usuario,
          perfil: u.rol.codigo,
          intentos: invitacion.intentos,
          identidades_locales_retiradas: u.identidades.length,
          correo_ajeno_en_auth0: correoAjeno,
          auth0_modificado: false,
        },
      } });
      return { mensaje: 'Invitación eliminada solo en SUPERINKA. Se libera el correo en SUPERINKA; su cuenta de Auth0 no cambia.' };
    }, { timeout: 120000 });
  }

  async reenviar(actor: string, id: string) {
    if (!this.configuracion().disponible)
      throw new ServiceUnavailableException(
        'Falta configurar el alta con Auth0.',
      );
    const operacion = randomUUID();
    const usuario = await this.prisma.$transaction(async (tx) => {
      await this.bloquear(tx, actor, id);
      const u = await tx.usuario.findUnique({
        where: { id_usuario: id },
        include: { invitacion: true },
      });
      if (!u?.invitacion || !u.correo)
        throw new NotFoundException('No hay una invitación para esta cuenta.');
      const i = u.invitacion,
        ahora = new Date();
      if (['activada', 'cancelada'].includes(i.estado))
        throw new ConflictException('Esta invitación ya no se puede reenviar.');
      if (i.procesando_hasta && i.procesando_hasta > ahora)
        throw new ConflictException('La invitación ya se está procesando.');
      if (i.id_operacion || i.estado === 'preparando')
        await tx.eventoHistorial.create({ data: {
          id_usuario_actor: actor, origen: 'usuario', accion: 'invitacion_modificada',
          elemento_tipo: 'usuario', id_elemento: id,
          detalle: { aprovisionamiento_incierto: true },
        } });
      if (i.enviada_en && ahora.getTime() - i.enviada_en.getTime() < 60000)
        throw new ConflictException('Espera un minuto antes de reenviar.');
      await tx.usuario.update({
        where: { id_usuario: id },
        data: { activo: false },
      });
      await tx.invitacionUsuario.update({
        where: { id_usuario: id },
        data: {
          estado: 'preparando',
          id_operacion: operacion,
          procesando_hasta: new Date(Date.now() + 120000),
          intentos: { increment: 1 },
          ultimo_error: null,
        },
      });
      await tx.eventoHistorial.create({ data: {
        id_usuario_actor: actor,
        origen: 'usuario',
        accion: 'invitacion_aprovisionamiento',
        elemento_tipo: 'usuario',
        id_elemento: id,
        detalle: { operacion, resultado: 'iniciado' },
      } });
      return u;
    });
    let sinCreacionConfirmada = true;
    try {
      if (usuario.invitacion?.correo_anterior_pendiente) {
        await this.auth0.retirarCorreo(
          id,
          usuario.invitacion.correo_anterior_pendiente,
        );
        await this.prisma.$transaction(async (tx) => {
          await this.bloquear(tx, actor, id);
          const i = await tx.invitacionUsuario.findUnique({
            where: { id_usuario: id },
          });
          if (i?.id_operacion !== operacion)
            throw new ConflictException('La invitación se ha cancelado.');
          await tx.invitacionUsuario.update({
            where: { id_usuario: id },
            data: { correo_anterior_pendiente: null },
          });
        });
      }
      sinCreacionConfirmada = false;
      const identidad = await this.auth0.prepararIdentidad(
        id,
        usuario.correo!,
        usuario.nombre_usuario,
      ).catch(error => {
        sinCreacionConfirmada = error instanceof AltaIdentidadNoIniciada;
        throw error;
      });
      await this.prisma.$transaction(async (tx) => {
        await this.bloquear(tx, actor, id);
        const i = await tx.invitacionUsuario.findUnique({
          where: { id_usuario: id },
        });
        if (i?.id_operacion !== operacion)
          throw new ConflictException('La invitación se ha cancelado.');
        const existente = await tx.identidadAcceso.findUnique({
          where: {
            emisor_sujeto: {
              emisor: identidad.emisor,
              sujeto: identidad.sujeto,
            },
          },
        });
        if (existente && (existente.id_usuario !== id || !existente.activa))
          throw new ConflictException(
            'La identidad ya pertenece a otra cuenta.',
          );
        const vinculada = existente ?? await tx.identidadAcceso.create({
          data: { id_usuario: id, ...identidad },
        });
        await tx.eventoHistorial.create({ data: {
          id_usuario_actor: actor,
          origen: 'usuario',
          accion: 'invitacion_aprovisionamiento',
          elemento_tipo: 'usuario',
          id_elemento: id,
          detalle: { operacion, resultado: 'vinculado', id_identidad_acceso: vinculada.id_identidad_acceso },
        } });
      });
      await this.auth0.autorizarEntrada(identidad.sujeto);
      await this.auth0.enviarInvitacion(usuario.correo!);
      return await this.prisma.$transaction(async (tx) => {
        await this.bloquear(tx, actor, id);
        const i = await tx.invitacionUsuario.findUnique({
          where: { id_usuario: id },
        });
        if (i?.id_operacion !== operacion)
          throw new ConflictException('La invitación se ha cancelado.');
        const ahora = new Date();
        await tx.invitacionUsuario.update({
          where: { id_usuario: id },
          data: {
            estado: 'enviada',
            enviada_en: ahora,
            vence_en: new Date(ahora.getTime() + 86400000),
            id_operacion: null,
            procesando_hasta: null,
          },
        });
        await tx.usuario.update({
          where: { id_usuario: id },
          data: { activo: true },
        });
        await tx.eventoHistorial.create({
          data: {
            id_usuario_actor: actor,
            origen: 'usuario',
            accion: 'invitacion_enviada',
            elemento_tipo: 'usuario',
            id_elemento: id,
            detalle: { aprovisionamiento_operacion: operacion },
          },
        });
        return {
          id_usuario: id,
          mensaje:
            'Auth0 aceptó el envío. La persona debe establecer su contraseña y entrar antes de 24 horas.',
        };
      });
    } catch (error) {
      // Una cancelación concurrente nunca puede ser sobrescrita por un envío tardío.
      await this.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario = ${id}::uuid FOR UPDATE`;
        const cambio = await tx.invitacionUsuario.updateMany({
          where: { id_usuario: id, id_operacion: operacion },
          data: {
            estado: 'error',
            ultimo_error: 'envio_no_completado',
            id_operacion: null,
            procesando_hasta: null,
          },
        });
        // Solo una comprobación previa concluyente o una falla antes de
        // solicitar el alta puede resolver un intento sin vincular identidad.
        // Los resultados desconocidos conservan el evento iniciado.
        if (cambio.count === 1 && sinCreacionConfirmada)
          await tx.eventoHistorial.create({ data: {
            id_usuario_actor: actor,
            origen: 'usuario',
            accion: 'invitacion_aprovisionamiento',
            elemento_tipo: 'usuario',
            id_elemento: id,
            detalle: { operacion, resultado: 'sin_creacion' },
          } });
      });
      throw error;
    }
  }
}
