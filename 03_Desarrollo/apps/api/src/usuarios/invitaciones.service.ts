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
import { Auth0AdministracionService } from './auth0-administracion.service';
import { InvitarUsuarioDto, ListarUsuariosDto } from './usuarios.dto';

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
    const where: Prisma.UsuarioWhereInput = query.buscar
      ? {
          OR: [
            { nombre_usuario: { contains: query.buscar, mode: 'insensitive' } },
            { correo: { contains: query.buscar, mode: 'insensitive' } },
          ],
        }
      : {};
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
            },
          },
        },
      }),
    ]);
    return {
      pagina,
      total,
      total_paginas: Math.ceil(total / limite),
      elementos,
    };
  }

  private async bloquear(
    tx: Prisma.TransactionClient,
    actor: string,
    usuario?: string,
  ) {
    await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario = ${actor}::uuid OR id_usuario = ${usuario ?? actor}::uuid ORDER BY id_usuario FOR UPDATE`;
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
    const id = await this.prisma.$transaction(async (tx) => {
      await this.bloquear(tx, actor);
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(2201, hashtext(${dto.correo}))::text`;
      if (
        await tx.usuario.findFirst({
          where: { correo: { equals: dto.correo, mode: 'insensitive' } },
        })
      )
        throw new ConflictException(
          'Ese correo ya está registrado. Consulta su cuenta antes de continuar.',
        );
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
    });
    return this.reenviar(actor, id);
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
      return u;
    });
    try {
      const identidad = await this.auth0.prepararIdentidad(
        id,
        usuario.correo!,
        usuario.nombre_usuario,
      );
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
        if (existente && existente.id_usuario !== id)
          throw new ConflictException(
            'La identidad ya pertenece a otra cuenta.',
          );
        if (!existente)
          await tx.identidadAcceso.create({
            data: { id_usuario: id, ...identidad },
          });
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
      await this.prisma.invitacionUsuario.updateMany({
        where: { id_usuario: id, id_operacion: operacion },
        data: {
          estado: 'error',
          ultimo_error: 'envio_no_completado',
          id_operacion: null,
          procesando_hasta: null,
        },
      });
      throw error;
    }
  }
}
