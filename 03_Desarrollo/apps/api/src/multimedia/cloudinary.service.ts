import { BadGatewayException, Injectable } from '@nestjs/common';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';
import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { resolve } from 'node:path';

type MetricaProveedor = { usado: number | null; limite: number | null };
type UsoProveedor = {
  consultado_en: string;
  actualizado_en: string | null;
  plan: string | null;
  almacenamiento: MetricaProveedor;
  transferencia: MetricaProveedor;
  transformaciones: MetricaProveedor;
  creditos: MetricaProveedor;
};
function numeroProveedor(valor: unknown) {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 ? valor : null;
}
function metricaProveedor(valor: unknown): MetricaProveedor {
  const campos = (valor ?? {}) as Record<string, unknown>;
  return { usado: numeroProveedor(campos.usage), limite: numeroProveedor(campos.limit) };
}

@Injectable()
export class CloudinaryService {
  private usoAnterior: UsoProveedor | null = null;
  private siguienteConsulta = 0;
  private consultaUso?: Promise<{ datos: UsoProveedor | null; desactualizado: boolean }>;
  readonly espacio: string;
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

  consultarUso() {
    if (this.consultaUso) return this.consultaUso;
    if (Date.now() < this.siguienteConsulta)
      return Promise.resolve({ datos: this.usoAnterior, desactualizado: !this.usoAnterior ||
        Date.now() - Date.parse(this.usoAnterior.consultado_en) >= 600_000 });
    this.consultaUso = this.leerUso().finally(() => { this.consultaUso = undefined; });
    return this.consultaUso;
  }

  private async leerUso() {
    try {
      const r = await cloudinary.api.usage({ ...this.credenciales, timeout: 10000 }) as Record<string, unknown>;
      this.usoAnterior = {
        consultado_en: new Date().toISOString(),
        actualizado_en: typeof r.last_updated === 'string' ? r.last_updated : null,
        plan: typeof r.plan === 'string' ? r.plan : null,
        almacenamiento: metricaProveedor(r.storage),
        transferencia: metricaProveedor(r.bandwidth),
        transformaciones: metricaProveedor(r.transformations),
        creditos: metricaProveedor(r.credits),
      };
      this.siguienteConsulta = Date.now() + 600_000;
      return { datos: this.usoAnterior, desactualizado: false };
    } catch {
      this.siguienteConsulta = Date.now() + 600_000;
      return { datos: this.usoAnterior, desactualizado: true };
    }
  }

  async subirImagen(
    buffer: Buffer,
    identificador = `portal-noticias/editorial/${randomUUID()}`,
  ): Promise<UploadApiResponse> {
    try {
      const resultado = await new Promise<UploadApiResponse>(
        (resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              ...this.credenciales,
              public_id: identificador,
              resource_type: 'image',
              type: 'authenticated',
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
      // El servicio registra la operación y reconcilia el identificador tras el plazo de seguridad.
      throw new BadGatewayException('No se pudo subir la imagen a Cloudinary.');
    }
  }

  async eliminarCargaReciente(
    identificador: string,
    entrega: 'upload' | 'authenticated' = 'authenticated',
  ): Promise<void> {
    if (!/^portal-noticias\/editorial\/[0-9a-f-]{36}$/i.test(identificador)) {
      throw new BadGatewayException(
        'El identificador de la carga no es válido.',
      );
    }
    return this.eliminarRecurso(identificador, entrega);
  }

  async eliminarInstitucional(identificador: string): Promise<void> {
    if (!/^portal-noticias\/institucional\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identificador)) {
      throw new BadGatewayException('El identificador institucional no es válido.');
    }
    return this.eliminarRecurso(identificador, 'authenticated');
  }

  private async eliminarRecurso(identificador: string, entrega: 'upload' | 'authenticated') {
    try {
      const opciones = {
        ...this.credenciales,
        resource_type: 'image' as const,
        type: entrega,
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

  async descargarImagen(
    identificador: string,
    formato: string,
    entrega: 'upload' | 'authenticated',
  ): Promise<Buffer> {
    try {
      const url = cloudinary.utils.private_download_url(
        identificador,
        formato === 'jpeg' ? 'jpg' : formato,
        {
          ...this.credenciales,
          resource_type: 'image',
          type: entrega,
          expires_at: Math.floor(Date.now() / 1000) + 60,
          attachment: false,
        },
      );
      const respuesta = await fetch(url, {
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
      });
      if (!respuesta.ok || !respuesta.body) throw new Error();
      const partes: Uint8Array[] = [];
      let bytes = 0;
      for await (const parte of respuesta.body) {
        bytes += parte.length;
        if (bytes > 2_000_000) throw new Error();
        partes.push(parte);
      }
      return Buffer.concat(partes);
    } catch {
      throw new BadGatewayException(
        'No se pudo entregar la imagen. Intenta nuevamente.',
      );
    }
  }
}
