import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';
import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { resolve } from 'node:path';

@Injectable()
export class CloudinaryService {
  readonly espacio: string;
  private readonly logger = new Logger(CloudinaryService.name);
  private readonly credenciales: {
    cloud_name: string;
    api_key: string;
    api_secret: string;
    secure: boolean;
  };

  constructor() {
    config({ path: resolve(__dirname, '../../../../.env'), quiet: true });
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
    if (!cloudName || !apiKey || !apiSecret) {
      throw new Error('Falta completar la configuración de Cloudinary.');
    }
    this.espacio = cloudName;
    this.credenciales = {
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    };
    cloudinary.config(this.credenciales);
  }

  async comprobarConexion(): Promise<void> {
    try {
      await cloudinary.api.ping({ ...this.credenciales, timeout: 10000 });
    } catch {
      throw new BadGatewayException(
        'No se pudo verificar la conexión con Cloudinary.',
      );
    }
  }

  async subirImagen(buffer: Buffer): Promise<UploadApiResponse> {
    const identificador = `portal-noticias/editorial/${randomUUID()}`;
    try {
      const resultado = await new Promise<UploadApiResponse>(
        (resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              ...this.credenciales,
              public_id: identificador,
              resource_type: 'image',
              type: 'upload',
              overwrite: false,
              allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
              timeout: 15000,
            },
            (error, respuesta) => {
              if (error || !respuesta)
                reject(new Error('Cloudinary rechazó la carga.'));
              else resolve(respuesta);
            },
          );
          stream.on('error', reject);
          stream.end(buffer);
        },
      );
      if (resultado.public_id !== identificador) {
        throw new Error('El identificador de la carga no coincide.');
      }
      return resultado;
    } catch {
      // El proveedor puede haber recibido el archivo aunque falle la respuesta.
      await this.limpiarCargaFallida(identificador);
      throw new BadGatewayException('No se pudo subir la imagen a Cloudinary.');
    }
  }

  async eliminarCargaReciente(identificador: string): Promise<void> {
    if (!/^portal-noticias\/editorial\/[0-9a-f-]{36}$/i.test(identificador)) {
      throw new BadGatewayException(
        'El identificador de la carga no es válido.',
      );
    }
    try {
      const opciones = {
        ...this.credenciales,
        resource_type: 'image' as const,
        type: 'upload' as const,
        invalidate: true,
        timeout: 15000,
      };
      const resultado = (await cloudinary.uploader.destroy(
        identificador,
        opciones,
      )) as { result: string };
      if (!['ok', 'not found'].includes(resultado.result)) {
        throw new Error('Cloudinary no confirmó la eliminación.');
      }
    } catch {
      throw new BadGatewayException(
        'No se pudo retirar la carga incompleta de Cloudinary.',
      );
    }
  }

  async limpiarCargaFallida(identificador: string): Promise<void> {
    try {
      await this.eliminarCargaReciente(identificador);
    } catch {
      // Solo identificadores de operación: nunca credenciales ni errores del SDK.
      this.logger.error(
        `Carga pendiente de limpieza: ${this.espacio}/${identificador}`,
      );
    }
  }
}
