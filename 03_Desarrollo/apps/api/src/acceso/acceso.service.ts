import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../base-datos/prisma.service';
import type { Prisma } from '../generado/prisma/client';

@Injectable()
export class AccesoService {
  constructor(private readonly prisma: PrismaService) {}

  private buscarIdentidad(
    emisor: string,
    sujeto: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    return db.identidadAcceso.findUnique({
      where: { emisor_sujeto: { emisor, sujeto } },
      select: {
        id_identidad_acceso: true,
        id_usuario: true,
        activa: true,
        usuario: {
          select: {
            invitacion: { select: { estado: true, vence_en: true, requiere_correo_exacto: true } },
            activo: true,
            correo: true,
            actualizado_en: true,
            nombre_usuario: true,
            rol: { select: { codigo: true } },
          },
        },
      },
    });
  }

  async registrarSesion(
    emisor: string,
    sujeto: string,
    idToken: string,
    correoVerificado = false,
    correoIdentidad?: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const previa = await this.buscarIdentidad(emisor, sujeto, tx);
      if (!previa) return;
      // Comparte el bloqueo con la desactivación para evitar altas de sesión tardías.
      await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario = ${previa.id_usuario}::uuid FOR UPDATE`;
      const identidad = await this.buscarIdentidad(emisor, sujeto, tx);
      if (!identidad?.activa || !identidad.usuario.activo) return;
      const ahora = new Date();
      const invitacion = identidad.usuario.invitacion;
      if (invitacion && invitacion.estado !== 'activada') {
        if (
          invitacion.estado !== 'enviada' ||
          !invitacion.vence_en ||
          invitacion.vence_en <= ahora ||
          !correoVerificado ||
          (invitacion.requiere_correo_exacto && (!correoIdentidad || correoIdentidad.toLowerCase() !== identidad.usuario.correo?.toLowerCase()))
        )
          throw new ForbiddenException(
            'Completa la invitación vigente y verifica tu correo antes de entrar.',
          );
        await tx.invitacionUsuario.update({
          where: { id_usuario: identidad.id_usuario },
          data: { estado: 'activada', activada_en: ahora },
        });
        await tx.eventoHistorial.create({
          data: {
            id_usuario_actor: identidad.id_usuario,
            origen: 'usuario',
            accion: 'invitacion_activada',
            elemento_tipo: 'usuario',
            id_elemento: identidad.id_usuario,
          },
        });
      }
      await tx.sesionUsuario.create({
        data: {
          id_usuario: identidad.id_usuario,
          id_identidad_acceso: identidad.id_identidad_acceso,
          token_hash: this.hash(idToken),
          iniciada_en: ahora,
          ultima_actividad_en: ahora,
          vence_en: new Date(ahora.getTime() + 8 * 60 * 60 * 1000),
        },
      });
    });
  }

  async consultarCuenta(emisor: string, sujeto: string, idToken: string, renovarActividad = true) {
    const identidad = await this.buscarIdentidad(emisor, sujeto);
    if (!identidad?.activa || !identidad.usuario.activo) {
      throw new ForbiddenException('Tu cuenta no esta habilitada en el portal');
    }

    const ahora = new Date();
    const where: Prisma.SesionUsuarioWhereInput = {
        token_hash: this.hash(idToken),
        id_identidad_acceso: identidad.id_identidad_acceso,
        revocada_en: null,
        vence_en: { gt: ahora },
        iniciada_en: { gte: identidad.usuario.actualizado_en },
        ultima_actividad_en: {
          gt: new Date(ahora.getTime() - 30 * 60 * 1000),
          lte: ahora,
        },
        identidad: { activa: true },
        usuario: {
          activo: true,
          actualizado_en: identidad.usuario.actualizado_en,
        },
    };
    const vigentes = renovarActividad
      ? (await this.prisma.sesionUsuario.updateMany({ where, data: { ultima_actividad_en: ahora } })).count
      : await this.prisma.sesionUsuario.count({ where });
    if (vigentes !== 1) {
      throw new UnauthorizedException('La sesión ya no está vigente.');
    }

    return {
      id_usuario: identidad.id_usuario,
      nombre: identidad.usuario.nombre_usuario,
      rol: identidad.usuario.rol.codigo,
    };
  }

  async cerrarSesion(idToken: string) {
    await this.prisma.sesionUsuario.updateMany({
      where: { token_hash: this.hash(idToken), revocada_en: null },
      data: { revocada_en: new Date(), motivo_revocacion: 'cierre_voluntario' },
    });
  }

  private hash(idToken: string): string {
    return createHash('sha256').update(idToken).digest('hex');
  }
}
