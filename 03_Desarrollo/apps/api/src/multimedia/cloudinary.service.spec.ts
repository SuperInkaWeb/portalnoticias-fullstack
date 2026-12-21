import { BadGatewayException } from '@nestjs/common';
import {
  v2 as cloudinary,
  type UploadApiOptions,
  type UploadApiResponse,
  type UploadResponseCallback,
} from 'cloudinary';
import { Writable } from 'node:stream';
import { CloudinaryService } from './cloudinary.service';

jest.mock('dotenv', () => ({ config: jest.fn() }));

describe('CloudinaryService', () => {
  const claves = [
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
  ];
  let anteriores: (string | undefined)[];
  beforeEach(() => {
    anteriores = claves.map((clave) => process.env[clave]);
    process.env.CLOUDINARY_CLOUD_NAME = 'cuenta-prueba';
    process.env.CLOUDINARY_API_KEY = '123456';
    process.env.CLOUDINARY_API_SECRET = 'secreto-de-prueba';
  });
  afterEach(() => {
    claves.forEach((clave, i) => {
      if (anteriores[i] === undefined) delete process.env[clave];
      else process.env[clave] = anteriores[i];
    });
    jest.restoreAllMocks();
  });

  it('rechaza configuración incompleta sin exponer secretos', () => {
    delete process.env.CLOUDINARY_API_KEY;
    expect(() => new CloudinaryService()).toThrow(
      'Falta completar la configuración de Cloudinary.',
    );
  });
  it('proyecta uso de proveedor y comparte solicitudes concurrentes sin inventar créditos', async () => {
    const uso = jest.spyOn(cloudinary.api, 'usage').mockResolvedValue({
      storage: { usage: 100, limit: 200 }, bandwidth: { usage: 50 }, plan: 'prueba', secreto: 'interno',
    });
    const servicio = new CloudinaryService();
    const [a, b] = await Promise.all([servicio.consultarUso(), servicio.consultarUso()]);
    expect(a).toEqual(b);
    expect(a.datos?.almacenamiento).toEqual({ usado: 100, limite: 200 });
    expect(a.datos?.creditos).toEqual({ usado: null, limite: null });
    expect(JSON.stringify(a)).not.toContain('interno');
    await servicio.consultarUso();
    expect(uso).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 429, 'timeout'])('oculta error de uso %s y aplica espera antes de reintentar', async (codigo) => {
    const uso = jest.spyOn(cloudinary.api, 'usage').mockRejectedValue({ http_code: codigo });
    const servicio = new CloudinaryService();
    expect(await servicio.consultarUso()).toEqual({ datos: null, desactualizado: true });
    await servicio.consultarUso();
    expect(uso).toHaveBeenCalledTimes(1);
  });
  it('conserva la última lectura fechada si el proveedor falla al renovar la caché', async () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date('2026-12-17T13:00:00Z'));
      const uso = jest.spyOn(cloudinary.api, 'usage').mockResolvedValueOnce({ storage: { usage: 55 } }).mockRejectedValueOnce(new Error('timeout'));
      const servicio = new CloudinaryService();
      const primera = await servicio.consultarUso();
      jest.setSystemTime(new Date('2026-12-17T13:10:01Z'));
      expect(await servicio.consultarUso()).toEqual({ datos: primera.datos, desactualizado: true });
      expect(await servicio.consultarUso()).toEqual({ datos: primera.datos, desactualizado: true });
      expect(uso).toHaveBeenCalledTimes(2);
    } finally { jest.useRealTimers(); }
  });

  it('comprueba conexión sin subir archivos y oculta el error del SDK', async () => {
    const ping = jest
      .spyOn(cloudinary.api, 'ping')
      .mockResolvedValue({ status: 'ok' });
    const subir = jest.spyOn(cloudinary.uploader, 'upload_stream');
    const servicio = new CloudinaryService();
    await servicio.comprobarConexion();
    expect(subir).not.toHaveBeenCalled();
    ping.mockRejectedValueOnce(new Error('secreto-de-prueba'));
    await expect(servicio.comprobarConexion()).rejects.toThrow(
      'No se pudo verificar la conexión con Cloudinary.',
    );
  });

  it('sube bytes con identificadores nuevos y sobrescritura deshabilitada', async () => {
    const bytes: Buffer[] = [];
    const subir = jest
      .spyOn(cloudinary.uploader, 'upload_stream')
      .mockImplementation(
        (opciones?: UploadApiOptions, callback?: UploadResponseCallback) => {
          return new Writable({
            write(chunk: Buffer, _encoding, done) {
              bytes.push(chunk);
              done();
            },
            final(done) {
              callback?.(undefined, {
                public_id: opciones?.public_id,
              } as UploadApiResponse);
              done();
            },
          }) as ReturnType<typeof cloudinary.uploader.upload_stream>;
        },
      );
    const servicio = new CloudinaryService();
    const primera = await servicio.subirImagen(Buffer.from('primera'));
    const segunda = await servicio.subirImagen(Buffer.from('segunda'));
    expect(Buffer.concat(bytes).toString()).toBe('primerasegunda');
    expect(primera.public_id).not.toBe(segunda.public_id);
    expect(primera.public_id).toMatch(/^portal-noticias\/editorial\//);
    expect(subir).toHaveBeenCalledWith(
      expect.objectContaining({
        overwrite: false,
        resource_type: 'image',
        type: 'authenticated',
        api_secret: 'secreto-de-prueba',
        timeout: 15000,
      }),
      expect.any(Function),
    );
  });

  it('no destruye prematuramente una carga incierta; el registro persistente la concilia', async () => {
    jest.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation(() => {
      throw new Error('secreto-de-prueba');
    });
    const eliminar = jest.spyOn(cloudinary.uploader, 'destroy');
    await expect(
      new CloudinaryService().subirImagen(Buffer.from('imagen')),
    ).rejects.toThrow('No se pudo subir la imagen a Cloudinary.');
    expect(eliminar).not.toHaveBeenCalled();
  });

  it('no permite utilizar la limpieza interna con identificadores ajenos al prefijo editorial', async () => {
    const eliminar = jest.spyOn(cloudinary.uploader, 'destroy');
    await expect(
      new CloudinaryService().eliminarCargaReciente('otro-recurso'),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(eliminar).not.toHaveBeenCalled();
  });
  it('separa eliminación institucional y editorial', async () => {
    const eliminar = jest.spyOn(cloudinary.uploader, 'destroy').mockResolvedValue({ result: 'ok' });
    const servicio = new CloudinaryService();
    const institucional = 'portal-noticias/institucional/00000000-0000-4000-8000-000000000001';
    const editorial = 'portal-noticias/editorial/00000000-0000-4000-8000-000000000001';
    await expect(servicio.eliminarCargaReciente(institucional)).rejects.toThrow();
    await expect(servicio.eliminarInstitucional(editorial)).rejects.toThrow();
    expect(eliminar).not.toHaveBeenCalled();
    await servicio.eliminarInstitucional(institucional);
    expect(eliminar).toHaveBeenCalledWith(institucional, expect.objectContaining({ type: 'authenticated' }));
  });
  it('descarga los bytes a través del servidor sin devolver la URL firmada y oculta errores', async () => {
    const firmar = jest
      .spyOn(cloudinary.utils, 'private_download_url')
      .mockReturnValue('https://api.cloudinary.com/firma-solo-servidor');
    const pedir = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(new Uint8Array([1, 2, 3])));
    const r = await new CloudinaryService().descargarImagen(
      'portal-noticias/editorial/00000000-0000-4000-8000-000000000001',
      'png',
      'authenticated',
    );
    expect(r).toEqual(Buffer.from([1, 2, 3]));
    expect(firmar).toHaveBeenCalledWith(
      expect.any(String),
      'png',
      expect.objectContaining({
        type: 'authenticated',
        attachment: false,
        expires_at: expect.any(Number) as unknown,
      }),
    );
    expect(pedir).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ redirect: 'error' }),
    );
    pedir.mockRejectedValueOnce(new Error('secreto-de-prueba'));
    await expect(
      new CloudinaryService().descargarImagen('imagen', 'png', 'authenticated'),
    ).rejects.toThrow('No se pudo entregar la imagen.');
  });
});
