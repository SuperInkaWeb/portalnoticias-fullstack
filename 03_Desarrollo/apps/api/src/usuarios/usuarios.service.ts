import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../base-datos/prisma.service';

@Injectable()
export class UsuariosService {
  constructor(private readonly prisma: PrismaService) {}

  desactivar(id_actor: string, id_usuario: string) {
    return this.prisma.$transaction(async (tx) => {
      // El orden común evita que dos administradores se desactiven simultáneamente.
      await tx.$queryRaw`
        SELECT u.id_usuario FROM usuario u JOIN rol r ON r.id_rol = u.id_rol
        WHERE u.id_usuario IN (${id_actor}::uuid, ${id_usuario}::uuid)
           OR (u.activo = true AND r.codigo = 'superadmin')
        ORDER BY u.id_usuario FOR UPDATE OF u
      `;
      const actor = await tx.usuario.findFirst({
        where: {
          id_usuario: id_actor,
          activo: true,
          rol: { codigo: 'superadmin' },
        },
      });
      if (!actor)
        throw new ForbiddenException(
          'La cuenta no está habilitada para gestionar usuarios.',
        );
      const cuenta = await tx.usuario.findUnique({
        where: { id_usuario },
        include: { rol: true },
      });
      if (!cuenta) throw new NotFoundException('El usuario no existe.');
      if (cuenta.activo && cuenta.rol.codigo === 'superadmin') {
        const administradores = await tx.usuario.count({
          where: { activo: true, rol: { codigo: 'superadmin' } },
        });
        if (administradores <= 1)
          throw new ConflictException(
            'Debe permanecer un Superadministrador activo.',
          );
      }

      const invitacionesCanceladas = await tx.invitacionUsuario.updateMany({
        where: { id_usuario, estado: { notIn: ['activada', 'cancelada'] } },
        data: {
          estado: 'cancelada',
          id_operacion: null,
          procesando_hasta: null,
        },
      });
      const ahora = new Date();
      if (cuenta.activo)
        await tx.usuario.update({
          where: { id_usuario },
          data: { activo: false },
        });
      const sesiones = await tx.sesionUsuario.updateMany({
        where: { id_usuario, revocada_en: null },
        data: { revocada_en: ahora, motivo_revocacion: 'cuenta_desactivada' },
      });
      if (
        cuenta.activo ||
        sesiones.count > 0 ||
        invitacionesCanceladas.count > 0
      ) {
        await tx.eventoHistorial.create({
          data: {
            id_usuario_actor: id_actor,
            origen: 'usuario',
            accion: 'usuario_desactivado',
            elemento_tipo: 'usuario',
            id_elemento: id_usuario,
            detalle: { sesiones_revocadas: sesiones.count },
          },
        });
      }
      return { id_usuario, activo: false, sesiones_revocadas: sesiones.count };
    });
  }
}
