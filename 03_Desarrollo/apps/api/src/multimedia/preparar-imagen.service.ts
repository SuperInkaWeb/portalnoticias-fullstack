import {
  BadRequestException,
  HttpException,
  Injectable,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import sharp from 'sharp';

export const MAXIMO_ORIGINAL_BYTES = 10_000_000;
const OBJETIVO_BYTES = 800_000;
const MAXIMO_FINAL_BYTES = 2_000_000;
const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

@Injectable()
export class PrepararImagenService {
  private activas = 0;

  async preparar(archivo: Express.Multer.File | undefined) {
    if (!archivo?.buffer?.length)
      throw new BadRequestException('Adjunta una imagen.');
    if (archivo.buffer.length > MAXIMO_ORIGINAL_BYTES)
      throw new PayloadTooLargeException('El original supera 10 MB.');
    if (this.activas >= 2)
      throw new HttpException(
        'Hay otras imágenes en preparación. Vuelve a intentarlo en un momento.',
        429,
      );
    this.activas++;
    try {
      return await this.procesar(archivo);
    } finally {
      this.activas--;
    }
  }

  private async procesar(archivo: Express.Multer.File) {
    try {
      const opciones = {
        failOn: 'warning' as const,
        limitInputPixels: 20_000_000,
      };
      const meta = await sharp(archivo.buffer, opciones).metadata();
      const formato = meta.format;
      if (formato !== 'jpeg' && formato !== 'png' && formato !== 'webp')
        throw new BadRequestException('Solo se permiten JPEG, PNG o WebP.');
      if (archivo.mimetype !== MIME[formato])
        throw new BadRequestException(
          'El tipo declarado no coincide con la imagen.',
        );
      if ((meta.pages ?? 1) > 1)
        throw new BadRequestException(
          'Selecciona una imagen estática, sin animación.',
        );
      const girada = (meta.orientation ?? 1) >= 5;
      const ancho = (girada ? meta.height : meta.width) ?? 0;
      const alto = (girada ? meta.width : meta.height) ?? 0;
      if (Math.min(ancho, alto) < 600)
        throw new BadRequestException(
          'La imagen debe medir al menos 600 × 600 píxeles.',
        );
      await sharp(archivo.buffer, opciones).stats();
      const original = {
        tamano_bytes: archivo.buffer.length,
        ancho_px: ancho,
        alto_px: alto,
        formato,
      };
      const orientada = !meta.orientation || meta.orientation === 1;
      const factor = Math.max(
        Math.min(1, 1920 / Math.max(ancho, alto)),
        600 / Math.min(ancho, alto),
      );
      const destino = {
        width: Math.round(ancho * factor),
        height: Math.round(alto * factor),
      };
      let buffer = archivo.buffer;
      let calidad: number | null = null;
      let salida = { ...original };
      let decision = 'original_liviano';
      let intentos = 0;
      if (buffer.length > OBJETIVO_BYTES || factor < 1 || !orientada) {
        let mejor:
          { data: Buffer; info: sharp.OutputInfo; calidad: number } | undefined;
        for (const q of [85, 80, 75, 70]) {
          const resultado = await sharp(archivo.buffer, opciones)
            .rotate()
            .resize({ ...destino, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: q, effort: 4 })
            .toBuffer({ resolveWithObject: true });
          intentos++;
          if (!mejor || resultado.data.length < mejor.data.length)
            mejor = { ...resultado, calidad: q };
          if (resultado.data.length <= OBJETIVO_BYTES) break;
        }
        if (
          mejor &&
          (mejor.data.length < buffer.length ||
            buffer.length > MAXIMO_FINAL_BYTES ||
            !orientada)
        ) {
          buffer = mejor.data;
          calidad = mejor.calidad;
          salida = {
            tamano_bytes: buffer.length,
            ancho_px: mejor.info.width,
            alto_px: mejor.info.height,
            formato: 'webp',
          };
          decision = factor < 1 ? 'reducida_y_comprimida' : 'comprimida';
        } else {
          decision = 'original_mas_liviano';
        }
      }
      if (buffer.length > MAXIMO_FINAL_BYTES)
        throw new UnprocessableEntityException(
          'No se logró una imagen de hasta 2 MB con calidad mínima de 70. Selecciona otro archivo o ajústalo manualmente.',
        );
      const aviso =
        buffer.length > OBJETIVO_BYTES
          ? 'Supera el objetivo de 800 KB, pero cumple el máximo de 2 MB. No reducimos más la calidad; revisa el resultado antes de guardar.'
          : null;
      return {
        original,
        conservar_original_permitido: orientada,
        resultado: salida,
        decision,
        calidad,
        intentos,
        aviso,
        objetivo_bytes: OBJETIVO_BYTES,
        reduccion_porcentaje:
          Math.round((1 - buffer.length / original.tamano_bytes) * 1000) / 10,
        tipo: MIME[salida.formato],
        contenido_base64: buffer.toString('base64'),
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new BadRequestException(
        'No se pudo preparar la imagen. Comprueba que sea válida y no supere 20 megapíxeles.',
      );
    }
  }
}
