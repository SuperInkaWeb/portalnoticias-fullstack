import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../base-datos/prisma.service';
import { CloudinaryService } from './cloudinary.service';
import { validarImagen } from './validar-imagen';

@Injectable()
export class MultimediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  async subir(
    idUsuario: string,
    archivo: Express.Multer.File | undefined,
    creditoOrigen: string,
  ) {
    // Comprobación antes de cualquier efecto externo, también para llamadas internas.
    const credito = creditoOrigen?.trim();
    if (!credito || Array.from(credito).length > 500) {
      throw new BadRequestException(
        'El crédito de origen es obligatorio y admite hasta 500 caracteres.',
      );
    }
    const metadatos = await validarImagen(archivo);
    if (!archivo) throw new BadRequestException('Debes adjuntar una imagen.');

    const resultado = await this.cloudinary.subirImagen(archivo.buffer);
    try {
      const formatoRemoto =
        resultado.format === 'jpg' ? 'jpeg' : resultado.format;
      if (!URL.canParse(resultado.secure_url)) {
        throw new BadGatewayException(
          'Cloudinary devolvió una ubicación de imagen inválida.',
        );
      }
      const url = new URL(resultado.secure_url);
      if (
        resultado.resource_type !== 'image' ||
        formatoRemoto !== metadatos.formato ||
        resultado.bytes !== metadatos.tamano_bytes ||
        resultado.width !== metadatos.ancho_px ||
        resultado.height !== metadatos.alto_px ||
        url.protocol !== 'https:' ||
        url.hostname !== 'res.cloudinary.com' ||
        !url.pathname.startsWith(`/${this.cloudinary.espacio}/`)
      ) {
        throw new BadGatewayException(
          'Cloudinary devolvió metadatos de imagen inconsistentes.',
        );
      }
      return await this.prisma.recursoMultimedia.create({
        data: {
          id_usuario_registrador: idUsuario,
          tipo: 'imagen',
          proveedor: 'cloudinary',
          espacio_proveedor: this.cloudinary.espacio,
          identificador_externo: resultado.public_id,
          ubicacion: resultado.secure_url,
          ...metadatos,
          credito_origen: credito,
        },
      });
    } catch (error) {
      await this.cloudinary.limpiarCargaFallida(resultado.public_id);
      throw error;
    }
  }

  async listar(idUsuario: string, pagina: number, limite: number) {
    return this.prisma.$transaction(
      async (tx) => {
        const where = {
          id_usuario_registrador: idUsuario,
          tipo: 'imagen',
          proveedor: 'cloudinary',
          activo: true,
        };
        const total = await tx.recursoMultimedia.count({ where });
        const elementos = await tx.recursoMultimedia.findMany({
          where,
          orderBy: [{ creado_en: 'desc' }, { id_recurso_multimedia: 'asc' }],
          skip: (pagina - 1) * limite,
          take: limite,
        });
        return {
          pagina,
          limite,
          total,
          total_paginas: Math.ceil(total / limite),
          elementos,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async consultar(idUsuario: string, id: string) {
    const recurso = await this.prisma.recursoMultimedia.findFirst({
      where: {
        id_recurso_multimedia: id,
        id_usuario_registrador: idUsuario,
        tipo: 'imagen',
        proveedor: 'cloudinary',
        activo: true,
      },
    });
    if (!recurso) throw new NotFoundException('La imagen no está disponible.');
    return recurso;
  }
}
