import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { isEmail } from 'class-validator';
import { PrismaService } from '../base-datos/prisma.service';
import { SolicitarDatosDto } from './usuarios.dto';

type Solicitud = { usuario: string; tipo: 'nombre' | 'correo'; valor: string };
@Injectable()
export class SolicitudesDatosService {
  constructor(private readonly prisma: PrismaService) {}

  equipo(actor: string) {
    return this.prisma.usuario.findMany({
      where: { id_supervisor: actor, rol: { codigo: 'editor' }, activo: true },
      select: { id_usuario: true, nombre_usuario: true },
      orderBy: { nombre_usuario: 'asc' },
    });
  }

  solicitar(actor: string, dto: SolicitarDatosDto) {
    const usuario = dto.id_usuario ?? actor;
    const valor = dto.tipo === 'correo' ? dto.valor.toLowerCase() : dto.valor;
    if (dto.tipo === 'correo' ? !isEmail(valor) : valor.length > 120)
      throw new BadRequestException('El dato solicitado no es válido.');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario IN (${actor}::uuid, ${usuario}::uuid) ORDER BY id_usuario FOR UPDATE`;
      const solicitante = await tx.usuario.findFirst({
        where: { id_usuario: actor, activo: true },
        include: { rol: true },
      });
      const destino = await tx.usuario.findUnique({
        where: { id_usuario: usuario },
      });
      if (
        !solicitante ||
        !destino ||
        solicitante.rol.codigo === 'superadmin' ||
        (usuario !== actor &&
          (solicitante.rol.codigo !== 'supervisor' ||
            destino.id_supervisor !== actor))
      )
        throw new ForbiddenException(
          'Solo puedes solicitar tus datos o canalizar solicitudes de tu equipo.',
        );
      const id = randomUUID();
      await tx.eventoHistorial.create({
        data: {
          id_usuario_actor: actor,
          origen: 'usuario',
          accion: 'solicitud_dato_usuario',
          elemento_tipo: 'solicitud_dato_usuario',
          id_elemento: id,
          detalle: { usuario, tipo: dto.tipo, valor },
        },
      });
      return { id, mensaje: 'Solicitud enviada al Superadministrador.' };
    });
  }

  async pendientes() {
    const eventos = await this.prisma.eventoHistorial.findMany({
      where: {
        accion: { in: ['solicitud_dato_usuario', 'solicitud_dato_resuelta'] },
      },
      orderBy: { ocurrido_en: 'desc' },
    });
    const resueltas = new Set(
      eventos
        .filter((e) => e.accion === 'solicitud_dato_resuelta')
        .map((e) => e.id_elemento),
    );
    const pendientes = eventos.filter(
      (e) =>
        e.accion === 'solicitud_dato_usuario' && !resueltas.has(e.id_elemento),
    );
    const ids = [
      ...new Set(pendientes.map((e) => (e.detalle as Solicitud).usuario)),
    ];
    const usuarios = await this.prisma.usuario.findMany({
      where: { id_usuario: { in: ids } },
      select: { id_usuario: true, nombre_usuario: true },
    });
    return pendientes.map((e) => ({
      id: e.id_elemento,
      ...(e.detalle as Solicitud),
      nombre_usuario:
        usuarios.find((u) => u.id_usuario === (e.detalle as Solicitud).usuario)
          ?.nombre_usuario ?? 'Cuenta registrada',
      ocurrida_en: e.ocurrido_en,
    }));
  }

  resolver(actor: string, id: string, aprobar: boolean) {
    return this.prisma.$transaction(async (tx) => {
      const solicitud = await tx.eventoHistorial.findFirst({
        where: { accion: 'solicitud_dato_usuario', id_elemento: id },
      });
      if (!solicitud) throw new NotFoundException('Solicitud no encontrada.');
      const detalle = solicitud.detalle as Solicitud;
      await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario IN (${actor}::uuid, ${detalle.usuario}::uuid) ORDER BY id_usuario FOR UPDATE`;
      if (
        !(await tx.usuario.findFirst({
          where: {
            id_usuario: actor,
            activo: true,
            rol: { codigo: 'superadmin' },
          },
        }))
      )
        throw new ForbiddenException(
          'Solo el Superadministrador resuelve solicitudes.',
        );
      if (
        await tx.eventoHistorial.findFirst({
          where: { accion: 'solicitud_dato_resuelta', id_elemento: id },
        })
      )
        throw new ConflictException('La solicitud ya se resolvió.');
      if (aprobar) {
        if (detalle.tipo === 'nombre')
          await tx.usuario.update({
            where: { id_usuario: detalle.usuario },
            data: { nombre_usuario: detalle.valor },
          });
        else {
          const cuenta = await tx.usuario.findUnique({
            where: { id_usuario: detalle.usuario },
            include: { invitacion: true },
          });
          if (
            cuenta?.correo !== detalle.valor ||
            cuenta.invitacion?.estado !== 'activada'
          )
            throw new ConflictException(
              'Recupera primero el correo desde Modificar usuario y espera la verificación del destinatario.',
            );
        }
      }
      await tx.eventoHistorial.create({
        data: {
          id_usuario_actor: actor,
          origen: 'usuario',
          accion: 'solicitud_dato_resuelta',
          elemento_tipo: 'solicitud_dato_usuario',
          id_elemento: id,
          detalle: { aprobada: aprobar, usuario: detalle.usuario },
        },
      });
      return {
        mensaje: aprobar ? 'Solicitud atendida.' : 'Solicitud rechazada.',
      };
    });
  }
}
