import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  PayloadTooLargeException,
} from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import sharp from 'sharp';
import { CloudinaryService } from '../multimedia/cloudinary.service';
import { MAXIMO_IMAGEN_BYTES } from '../multimedia/limites-multimedia';

export const carpetaBanner = 'portal-noticias/publicidad/';
export function esArchivoBanner(id: string) {
  return /^portal-noticias\/publicidad\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    id,
  );
}

export async function validarArchivoBanner(archivo: Express.Multer.File) {
  if (archivo.buffer.length > MAXIMO_IMAGEN_BYTES)
    throw new PayloadTooLargeException('Selecciona una imagen de hasta 2 MB.');
  if (!archivo.buffer.length)
    throw new BadRequestException('El archivo de imagen está vacío.');
  const extension = archivo.originalname
    ?.match(/\.([a-z]+)$/i)?.[1]
    .toLowerCase();
  const formatoEsperado = extension === 'jpg' ? 'jpeg' : extension;
  if (
    !formatoEsperado ||
    !['jpeg', 'png', 'webp'].includes(formatoEsperado) ||
    archivo.mimetype !== `image/${formatoEsperado}`
  )
    throw new BadRequestException(
      'Usa un archivo JPG, JPEG, PNG o WebP con extensión y tipo coherentes.',
    );
  try {
    const imagen = sharp(archivo.buffer, {
      failOn: 'warning',
      limitInputPixels: 16_000_000,
    });
    const { formato, paginas } = await imagen
      .metadata()
      .then((m) => ({ formato: m.format, paginas: m.pages ?? 1 }));
    if (formato !== formatoEsperado || paginas !== 1)
      throw new BadRequestException(
        'El formato real no coincide o la imagen es animada.',
      );
    await imagen.stats();
    return { formato, tamano_bytes: archivo.buffer.length };
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    throw new BadRequestException(
      'La imagen está dañada o supera el límite de dimensiones.',
    );
  }
}

@Injectable()
export class ArchivoBannerService {
  constructor(private readonly cloudinaryService: CloudinaryService) {}

  async subir(id: string, archivo: Express.Multer.File) {
    const respuesta = await this.cloudinaryService.subirImagen(
      archivo.buffer,
      id,
    );
    if (
      respuesta.type !== 'authenticated' ||
      respuesta.resource_type !== 'image' ||
      respuesta.bytes !== archivo.buffer.length
    )
      throw new BadGatewayException(
        'El proveedor no confirmó el banner original.',
      );
  }

  descargar(id: string, formato: string) {
    // Los archivos históricos fuera del espacio de publicidad no se gestionan como banners.
    if (!esArchivoBanner(id) || !['jpeg', 'png', 'webp'].includes(formato))
      throw new BadGatewayException(
        'La imagen publicitaria no está disponible.',
      );
    return this.cloudinaryService.descargarImagen(id, formato, 'authenticated');
  }

  async limpiar(id: string) {
    if (!esArchivoBanner(id))
      throw new Error('Identificador fuera del espacio de publicidad.');
    // CloudinaryService inicializa la configuración compartida del SDK.
    const opciones = {
      type: 'authenticated' as const,
      resource_type: 'image' as const,
      invalidate: true,
      timeout: 15000,
    };
    const respuesta = (await cloudinary.uploader.destroy(id, opciones)) as {
      result?: string;
    };
    if (respuesta.result !== 'ok' && respuesta.result !== 'not found')
      throw new Error('El proveedor no confirmó la eliminación del banner.');
  }
}
