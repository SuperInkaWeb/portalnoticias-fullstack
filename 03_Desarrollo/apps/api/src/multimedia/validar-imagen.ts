import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import sharp from 'sharp';
import {
  ALTO_MINIMO_IMAGEN,
  ANCHO_MINIMO_IMAGEN,
  MAXIMO_IMAGEN_BYTES,
} from './limites-multimedia';

const MIME_POR_FORMATO = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export async function validarImagen(archivo: Express.Multer.File | undefined) {
  if (!archivo?.buffer?.length) {
    throw new BadRequestException('Debes adjuntar una imagen.');
  }

  if (archivo.buffer.length > MAXIMO_IMAGEN_BYTES) {
    throw new PayloadTooLargeException('La imagen supera el máximo de 2 MB.');
  }

  try {
    const imagen = sharp(archivo.buffer, {
      failOn: 'warning',
    });

    const metadatos = await imagen.metadata();
    const formato = metadatos.format;

    if (formato !== 'jpeg' && formato !== 'png' && formato !== 'webp') {
      throw new BadRequestException(
        'Solo se permiten imágenes JPEG, PNG o WebP.',
      );
    }

    const extension = archivo.originalname
      ?.match(/\.([a-z0-9]+)$/i)?.[1]
      ?.toLowerCase();
    if (extension !== formato && !(formato === 'jpeg' && extension === 'jpg'))
      throw new BadRequestException(
        'La extensión no coincide con el formato de la imagen.',
      );

    if (archivo.mimetype !== MIME_POR_FORMATO[formato]) {
      throw new BadRequestException(
        'El tipo declarado no coincide con el formato de la imagen.',
      );
    }

    if (!metadatos.width || !metadatos.height) {
      throw new BadRequestException(
        'No se pudieron obtener las dimensiones de la imagen.',
      );
    }

    if (
      metadatos.width < ANCHO_MINIMO_IMAGEN ||
      metadatos.height < ALTO_MINIMO_IMAGEN
    ) {
      throw new BadRequestException(
        'La imagen debe medir al menos 600 × 600 píxeles.',
      );
    }

    await imagen.stats();

    return {
      formato,
      tamano_bytes: archivo.buffer.length,
      ancho_px: metadatos.width,
      alto_px: metadatos.height,
    };
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw error;
    }

    throw new BadRequestException(
      'El archivo está dañado o no es una imagen válida.',
    );
  }
}
