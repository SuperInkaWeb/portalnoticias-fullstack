import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../base-datos/prisma.service';
import { Prisma } from '../generado/prisma/client';
import { CloudinaryService } from './cloudinary.service';
export function noticiaVisible(ahora = new Date()): Prisma.NoticiaWhereInput {
  return {
    estado_publicacion: 'publicada',
    enviada_papelera_en: null,
    publicada_en: { lte: ahora },
    OR: [
      { retiro_programado_en: null },
      { retiro_programado_en: { gt: ahora } },
    ],
    version_publica: {
      is: {
        estado_trabajo: 'cerrada',
        OR: [
          { revisiones: { some: {
            decision: 'aprobada',
            decidida_en: { lte: ahora },
            publicacion_autorizada_en: { lte: ahora },
            modalidad_autorizada: { in: ['inmediata', 'programada'] },
          } } },
          { numero: 1, eventos: { some: {
            origen: { in: ['usuario', 'sistema'] }, accion: 'publicacion_institucional_inicial',
            id_elemento: 'superinka-institucional-inicial-v1', ocurrido_en: { lte: ahora },
          } } },
        ],
      },
    },
  };
}
@Injectable()
export class EntregaImagenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
  ) {}
  async obtener(id: string, cuenta?: { id_usuario: string; rol: string }) {
    const visible: Prisma.VersionNoticiaWhereInput = {
      selecciones_publicas: { some: noticiaVisible() },
    };
    const revision: Prisma.VersionNoticiaWhereInput = {
      estado_trabajo: {
        in:
          cuenta?.rol === 'supervisor'
            ? ['pendiente_aprobacion', 'devuelta', 'cerrada']
            : ['pendiente_aprobacion', 'cerrada'],
      },
      noticia: {
        ...(cuenta?.rol === 'supervisor'
          ? { editor: { id_supervisor: cuenta.id_usuario } }
          : {}),
      },
    };
    const referencias = (
      version: Prisma.VersionNoticiaWhereInput,
    ): Prisma.RecursoMultimediaWhereInput => ({
      OR: [
        { usos: { some: { version } } },
        { creditos_autoria: { some: { version } } },
      ],
    });
    const permiso: Prisma.RecursoMultimediaWhereInput = !cuenta
      ? referencias(visible)
      : cuenta.rol === 'editor'
        ? {
            OR: [
              { id_usuario_registrador: cuenta.id_usuario },
              referencias({
                noticia: { id_usuario_editor: cuenta.id_usuario },
              }),
            ],
          }
        : ['supervisor', 'superadmin'].includes(cuenta.rol)
          ? referencias(revision)
          : { id_recurso_multimedia: '00000000-0000-0000-0000-000000000000' };
    const recurso = await this.prisma.recursoMultimedia.findFirst({
      where: {
        AND: [
          {
            id_recurso_multimedia: id,
            tipo: 'imagen',
            proveedor: 'cloudinary',
            activo: true,
          },
          permiso,
        ],
      },
    });
    if (
      !recurso ||
      recurso.espacio_proveedor !== this.cloudinary.espacio ||
      !['jpeg', 'png', 'webp'].includes(recurso.formato ?? '')
    )
      throw new NotFoundException('La imagen no está disponible.');
    const buffer = await this.cloudinary.descargarImagen(
      recurso.identificador_externo,
      recurso.formato!,
      recurso.entrega_proveedor === 'authenticated'
        ? 'authenticated'
        : 'upload',
    );
    return { buffer, tipo: `image/${recurso.formato}` };
  }
}
