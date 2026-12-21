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

  async miPerfil(actor: string) {
    const u = await this.prisma.usuario.findFirst({ where: { id_usuario: actor, activo: true }, select: { nombre_usuario: true, correo: true, activo: true, rol: { select: { codigo: true } } } });
    if (!u) throw new ForbiddenException('La cuenta no está habilitada.');
    return u;
  }

  supervisores() {
    return this.prisma.usuario.findMany({
      where: { activo: true, rol: { codigo: 'supervisor' } },
      select: { id_usuario: true, nombre_usuario: true },
      orderBy: { nombre_usuario: 'asc' },
    });
  }

  asignarSupervisor(actor: string, editor: string, supervisor: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario IN (${actor}::uuid, ${editor}::uuid, ${supervisor}::uuid) ORDER BY id_usuario FOR UPDATE`;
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
          'Solo el Superadministrador puede asignar equipos.',
        );
      const cuenta = await tx.usuario.findFirst({
        where: { id_usuario: editor, rol: { codigo: 'editor' } },
      });
      if (!cuenta) throw new NotFoundException('El Editor no existe.');
      if (
        !(await tx.usuario.findFirst({
          where: {
            id_usuario: supervisor,
            activo: true,
            rol: { codigo: 'supervisor' },
          },
        }))
      )
        throw new ConflictException('Selecciona un Supervisor activo.');
      await tx.usuario.update({
        where: { id_usuario: editor },
        data: { id_supervisor: supervisor },
      });
      if (cuenta.id_supervisor !== supervisor)
        await tx.eventoHistorial.create({
          data: {
            id_usuario_actor: actor,
            origen: 'usuario',
            accion: 'supervisor_editor_asignado',
            elemento_tipo: 'usuario',
            id_elemento: editor,
            detalle: {
              id_supervisor_anterior: cuenta.id_supervisor,
              id_supervisor_nuevo: supervisor,
            },
          },
        });
      return { id_usuario: editor, id_supervisor: supervisor };
    });
  }

  modificarPerfil(
    actor: string,
    id: string,
    codigo: 'editor' | 'supervisor',
    supervisor?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario IN (${actor}::uuid, ${id}::uuid) OR id_usuario = ${supervisor ?? null}::uuid ORDER BY id_usuario FOR UPDATE`;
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
          'Solo el Superadministrador modifica perfiles.',
        );
      const cuenta = await tx.usuario.findUnique({
        where: { id_usuario: id },
        include: { rol: true },
      });
      if (!cuenta) throw new NotFoundException('El usuario no existe.');
      if (!['editor', 'supervisor'].includes(cuenta.rol.codigo))
        throw new ForbiddenException(
          'No puedes cambiar el perfil de un Superadministrador desde este formulario.',
        );
      if (cuenta.rol.codigo !== codigo) {
        if (await tx.usuario.count({ where: { id_supervisor: id } }))
          throw new ConflictException(
            'Reasigna sus editores a otro Supervisor antes de cambiar el perfil.',
          );
        if (
          await tx.noticia.count({
            where: {
              id_usuario_editor: id,
              enviada_papelera_en: null,
              versiones: {
                some: {
                  estado_trabajo: {
                    in: ['borrador', 'devuelta', 'pendiente_aprobacion'],
                  },
                },
              },
            },
          })
        )
          throw new ConflictException(
            'Resuelve o envía a Papelera sus borradores y revisiones pendientes antes de cambiar el perfil.',
          );
      }
      const responsable =
        codigo === 'editor' ? (supervisor ?? cuenta.id_supervisor) : null;
      if (
        codigo === 'editor' &&
        (!responsable ||
          responsable === id ||
          !(await tx.usuario.findFirst({
            where: {
              id_usuario: responsable,
              activo: true,
              rol: { codigo: 'supervisor' },
            },
          })))
      )
        throw new ConflictException(
          'Selecciona un Supervisor activo para el Editor.',
        );
      const rol = await tx.rol.findUniqueOrThrow({ where: { codigo } });
      await tx.usuario.update({
        where: { id_usuario: id },
        data: { id_rol: rol.id_rol, id_supervisor: responsable },
      });
      const cambio = codigo !== cuenta.rol.codigo;
      if (cambio)
        await tx.sesionUsuario.updateMany({
          where: { id_usuario: id, revocada_en: null },
          data: {
            revocada_en: new Date(),
            motivo_revocacion: 'perfil_modificado',
          },
        });
      if (cambio || responsable !== cuenta.id_supervisor)
        await tx.eventoHistorial.create({
          data: {
            id_usuario_actor: actor,
            origen: 'usuario',
            accion: 'perfil_usuario_modificado',
            elemento_tipo: 'usuario',
            id_elemento: id,
            detalle: {
              perfil_anterior: cuenta.rol.codigo,
              perfil_nuevo: codigo,
              id_supervisor_anterior: cuenta.id_supervisor,
              id_supervisor_nuevo: responsable,
            },
          },
        });
      return { id_usuario: id, rol: codigo, id_supervisor: responsable };
    });
  }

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
          ultimo_error: 'cancelacion_no_completada',
        },
      });
      if (invitacionesCanceladas.count > 0)
        await tx.identidadAcceso.updateMany({ where: { id_usuario }, data: { activa: false } });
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

  activar(actor: string, id: string) {
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario IN (${actor}::uuid, ${id}::uuid) ORDER BY id_usuario FOR UPDATE`;
      if (!await tx.usuario.findFirst({ where: { id_usuario: actor, activo: true, rol: { codigo: 'superadmin' } } }))
        throw new ForbiddenException('Solo el Superadministrador habilita cuentas.');
      const usuario = await tx.usuario.findUnique({ where: { id_usuario: id }, include: { invitacion: true, identidades: true } });
      if (!usuario) throw new NotFoundException('El usuario no existe.');
      if ((usuario.invitacion && usuario.invitacion.estado !== 'activada') || !usuario.identidades.some(i => i.activa))
        throw new ConflictException('Completa la invitación o la recuperación antes de habilitar el acceso.');
      if (!usuario.activo) {
        await tx.usuario.update({ where: { id_usuario: id }, data: { activo: true } });
        await tx.eventoHistorial.create({ data: { id_usuario_actor: actor, origen: 'usuario', accion: 'usuario_activado', elemento_tipo: 'usuario', id_elemento: id } });
      }
      return { id_usuario: id, activo: true };
    });
  }
}
