import { BadGatewayException, Logger } from '@nestjs/common';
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
        type: 'upload',
        api_secret: 'secreto-de-prueba',
        timeout: 15000,
      }),
      expect.any(Function),
    );
  });

  it('intenta limpiar cargas de resultado incierto sin exponer el error del SDK', async () => {
    jest.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation(() => {
      throw new Error('secreto-de-prueba');
    });
    const eliminar = jest
      .spyOn(cloudinary.uploader, 'destroy')
      .mockResolvedValue({ result: 'not found' });
    await expect(
      new CloudinaryService().subirImagen(Buffer.from('imagen')),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(eliminar).toHaveBeenCalledTimes(1);
  });

  it('registra la carga pendiente cuando falla la limpieza y conserva el error original', async () => {
    jest.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation(() => {
      throw new Error('secreto-de-prueba');
    });
    jest
      .spyOn(cloudinary.uploader, 'destroy')
      .mockRejectedValue(new Error('secreto-de-prueba'));
    const log = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    await expect(
      new CloudinaryService().subirImagen(Buffer.from('imagen')),
    ).rejects.toThrow('No se pudo subir la imagen a Cloudinary.');
    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(
        /^Carga pendiente de limpieza: cuenta-prueba\/portal-noticias\/editorial\//,
      ),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain('secreto-de-prueba');
  });

  it('no permite utilizar la limpieza interna con identificadores ajenos al prefijo editorial', async () => {
    const eliminar = jest.spyOn(cloudinary.uploader, 'destroy');
    await expect(
      new CloudinaryService().eliminarCargaReciente('otro-recurso'),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(eliminar).not.toHaveBeenCalled();
  });
});
