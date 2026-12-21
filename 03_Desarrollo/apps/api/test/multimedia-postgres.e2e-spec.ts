import { BadGatewayException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { UploadApiResponse } from 'cloudinary';
import 'express-openid-connect';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import sharp from 'sharp';
import { MultimediaModule } from '../src/multimedia/multimedia.module';
import { CloudinaryService } from '../src/multimedia/cloudinary.service';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';

const conPostgres =
  process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;
type Recurso = { id_recurso_multimedia: string; identificador_externo: string };

conPostgres('Día 12 - biblioteca con PostgreSQL y Cloudinary simulado', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let png: Buffer;
  let baseTotal: number;
  const usuarios = [randomUUID(), randomUUID()];
  const base = '/api/multimedia/imagenes';
  const subirImagen = jest.fn(async (buffer: Buffer, identificador: string) => {
    const datos = await sharp(buffer).metadata();
    return {
      public_id: identificador,
      type: 'authenticated',
      secure_url:
        'https://res.cloudinary.com/cuenta-prueba/image/upload/prueba.png',
      resource_type: 'image',
      width: datos.width,
      height: datos.height,
      format: datos.format === 'jpeg' ? 'jpg' : datos.format,
      bytes: buffer.length,
    } as UploadApiResponse;
  });
  const limpiarCargaFallida = jest.fn().mockResolvedValue(undefined);
  const eliminarCargaReciente = jest.fn().mockResolvedValue(undefined);
  const cargar = (buffer: Buffer = png, mime = 'image/png', rol = 'editor') =>
    request(app.getHttpServer())
      .post(base)
      .set('x-rol-prueba', rol)
      .field('id_operacion', randomUUID())
      .field('credito_origen', '  Agencia de prueba  ')
      .attach('archivo', buffer, {
        filename: 'imagen.' + mime.split('/')[1],
        contentType: mime,
      });
  const limpiar = async () => {
    const where = { id_usuario: { in: usuarios } };
    await prisma.eventoHistorial.deleteMany({
      where: { id_usuario_actor: { in: usuarios } },
    });
    await prisma.operacionMultimedia.deleteMany({ where });
    await prisma.periodoMultimedia.deleteMany({ where });
    await prisma.recursoMultimedia.deleteMany({
      where: { id_usuario_registrador: { in: usuarios } },
    });
  };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [MultimediaModule],
    })
      .overrideProvider(CloudinaryService)
      .useValue({
        espacio: 'cuenta-prueba',
        subirImagen,
        limpiarCargaFallida,
        eliminarCargaReciente,
      })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (_emisor: string, _sujeto: string, rol: string) => ({
          id_usuario: rol === 'otro-editor' ? usuarios[1] : usuarios[0],
          nombre: 'Personal de prueba',
          rol: rol === 'otro-editor' ? 'editor' : rol,
        }),
      })
      .compile();
    prisma = modulo.get(PrismaService);
    const rol = await prisma.rol.findUniqueOrThrow({
      where: { codigo: 'editor' },
    });
    await prisma.usuario.createMany({
      data: usuarios.map((id_usuario) => ({
        id_usuario,
        id_rol: rol.id_rol,
        nombre_usuario: 'Prueba multimedia',
        activo: true,
      })),
    });
    png = await sharp({
      create: { width: 1280, height: 720, channels: 3, background: '#125678' },
    })
      .png()
      .toBuffer();
    app = modulo.createNestApplication();
    app.useLogger(false);
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const rol = req.header('x-rol-prueba');
      if (rol)
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: rol,
            idTokenClaims: { iss: 'https://prueba.invalid/', sub: rol },
          },
        });
      next();
    });
    configurarApi(app);
    await app.init();
  });
  beforeEach(async () => {
    await limpiar();
    jest.clearAllMocks();
    baseTotal = await prisma.recursoMultimedia.count({
      where: {
        id_usuario_registrador: usuarios[0],
        activo: true,
        tipo: 'imagen',
        proveedor: 'cloudinary',
      },
    });
  });
  afterAll(async () => {
    try {
      await limpiar();
      await prisma.usuario.deleteMany({
        where: { id_usuario: { in: usuarios } },
      });
    } finally {
      await app.close();
    }
  });

  it.each(['jpeg', 'png', 'webp'] as const)(
    'registra %s y limita su biblioteca al propietario',
    async (formato) => {
      const buffer = await sharp(png).toFormat(formato).toBuffer();
      const respuesta = await cargar(buffer, `image/${formato}`).expect(201);
      const recurso = respuesta.body as Recurso;
      expect(respuesta.body).toMatchObject({
        id_usuario_registrador: usuarios[0],
        credito_origen: 'Agencia de prueba',
        formato,
        ancho_px: 1280,
        alto_px: 720,
        tamano_bytes: buffer.length,
        tipo: 'imagen',
        proveedor: 'cloudinary',
      });
      await request(app.getHttpServer())
        .get(`${base}/${recurso.id_recurso_multimedia}`)
        .set('x-rol-prueba', 'otro-editor')
        .expect(404);
      const ajena = await request(app.getHttpServer())
        .get(base)
        .set('x-rol-prueba', 'otro-editor')
        .expect(200);
      expect(ajena.body).toMatchObject({ total: 0, elementos: [] });
      const lectura = await request(app.getHttpServer())
        .get(`${base}/${recurso.id_recurso_multimedia}`)
        .set('x-rol-prueba', 'editor')
        .expect(200);
      expect(lectura.body).toEqual(respuesta.body);
      const pagina = await request(app.getHttpServer())
        .get(base)
        .set('x-rol-prueba', 'editor')
        .expect(200);
      expect(pagina.body).toMatchObject({ total: baseTotal + 1 });
      expect((pagina.body as { elementos: Recurso[] }).elementos).toEqual(
        expect.arrayContaining([expect.objectContaining(recurso)]),
      );
    },
  );

  it('acepta el mínimo de 600 × 600 y el límite exacto de 2 000 000 bytes', async () => {
    const pequena = await sharp(png).resize(600, 600).jpeg().toBuffer();
    await cargar(pequena, 'image/jpeg').expect(201);
    const exacto = Buffer.concat([
      pequena,
      Buffer.alloc(2000000 - pequena.length),
    ]);
    await cargar(exacto, 'image/jpeg').expect(201);
    expect(subirImagen).toHaveBeenCalledTimes(2);
  });

  it.each(['jpeg', 'png', 'webp'] as const)(
    'valida y sube %s de exactamente 600 × 600',
    async (formato) => {
      const buffer = await sharp(png)
        .resize(600, 600)
        .toFormat(formato)
        .toBuffer();
      const validacion = await request(app.getHttpServer())
        .post(base + '/validar')
        .set('x-rol-prueba', 'editor')
        .attach('archivo', buffer, {
          filename: `minimo.${formato}`,
          contentType: `image/${formato}`,
        })
        .expect(200);
      expect(validacion.body).toMatchObject({
        valida: true,
        ancho_px: 600,
        alto_px: 600,
      });
      const subida = await cargar(buffer, `image/${formato}`).expect(201);
      expect(subida.body).toMatchObject({ ancho_px: 600, alto_px: 600 });
      expect(subirImagen).toHaveBeenCalledTimes(1);
    },
  );

  it.each(
    (['jpeg', 'png', 'webp'] as const).flatMap((formato) =>
      [
        [599, 600],
        [600, 599],
        [487, 202],
        [1200, 599],
      ].map(([ancho, alto]) => ({ formato, ancho, alto })),
    ),
  )(
    'rechaza $formato de $ancho × $alto antes de contactar Cloudinary',
    async ({ formato, ancho, alto }) => {
      const buffer = await sharp(png)
        .resize(ancho, alto, { fit: 'fill' })
        .toFormat(formato)
        .toBuffer();
      const validacion = await request(app.getHttpServer())
        .post(base + '/validar')
        .set('x-rol-prueba', 'editor')
        .attach('archivo', buffer, {
          filename: `insuficiente.${formato}`,
          contentType: `image/${formato}`,
        })
        .expect(400);
      expect(validacion.body).toMatchObject({
        message: 'La imagen debe medir al menos 600 × 600 píxeles.',
      });
      await cargar(buffer, `image/${formato}`).expect(400);
      expect(subirImagen).not.toHaveBeenCalled();
      expect(
        await prisma.recursoMultimedia.count({
          where: { id_usuario_registrador: usuarios[0] },
        }),
      ).toBe(0);
    },
  );

  it('rechaza archivos grandes antes de enviarlos al proveedor', async () => {
    await cargar(Buffer.alloc(2000001)).expect(413);
    expect(subirImagen).not.toHaveBeenCalled();
  });

  it('rechaza texto disfrazado, MIME incorrecto, GIF, SVG y datos truncados', async () => {
    const gif = await sharp(png).gif().toBuffer();
    for (const [buffer, mime] of [
      [Buffer.from('no es una imagen'), 'image/png'],
      [png, 'image/jpeg'],
      [gif, 'image/gif'],
      [
        Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>',
        ),
        'image/svg+xml',
      ],
      [png.subarray(0, Math.floor(png.length / 2)), 'image/png'],
    ] as [Buffer, string][])
      await cargar(buffer, mime).expect(400);
    expect(subirImagen).not.toHaveBeenCalled();
  });

  it('exige archivo y crédito y rechaza campos adicionales y archivos duplicados', async () => {
    await request(app.getHttpServer())
      .post(base)
      .set('x-rol-prueba', 'editor')
      .field('id_operacion', randomUUID())
      .field('credito_origen', 'Agencia')
      .expect(400);
    await request(app.getHttpServer())
      .post(base)
      .set('x-rol-prueba', 'editor')
      .attach('archivo', png, { filename: 'a.png', contentType: 'image/png' })
      .expect(400);
    for (const credito of [' ', 'a'.repeat(501)]) {
      await request(app.getHttpServer())
        .post(base)
        .set('x-rol-prueba', 'editor')
        .field('id_operacion', randomUUID())
        .field('credito_origen', credito)
        .attach('archivo', png, { filename: 'a.png', contentType: 'image/png' })
        .expect(400);
    }
    await request(app.getHttpServer())
      .post(base)
      .set('x-rol-prueba', 'editor')
      .field('otro', 'dato')
      .attach('archivo', png, { filename: 'a.png', contentType: 'image/png' })
      .expect(400);
    await cargar().attach('archivo', png, 'b.png').expect(400);
    expect(subirImagen).not.toHaveBeenCalled();
  });

  it('cuenta caracteres Unicode del crédito de forma consistente con el DTO', async () => {
    await request(app.getHttpServer())
      .post(base)
      .set('x-rol-prueba', 'editor')
      .field('id_operacion', randomUUID())
      .field('credito_origen', '🙂'.repeat(500))
      .attach('archivo', png, { filename: 'a.png', contentType: 'image/png' })
      .expect(201);
    await request(app.getHttpServer())
      .post(base)
      .set('x-rol-prueba', 'editor')
      .field('id_operacion', randomUUID())
      .field('credito_origen', '🙂'.repeat(501))
      .attach('archivo', png, { filename: 'a.png', contentType: 'image/png' })
      .expect(400);
    expect(subirImagen).toHaveBeenCalledTimes(1);
  });

  it('exige sesión y restringe la carga al Editor, con consulta de recursos propios', async () => {
    await request(app.getHttpServer()).get(base).expect(401);
    await request(app.getHttpServer()).post(base).expect(401);
    await request(app.getHttpServer())
      .get(`${base}/${randomUUID()}`)
      .expect(401);
    for (const rol of ['supervisor', 'superadmin']) {
      await cargar(png, 'image/png', rol).expect(403);
      await request(app.getHttpServer())
        .get(base)
        .set('x-rol-prueba', rol)
        .expect(200);
    }
    await request(app.getHttpServer())
      .get(base)
      .set('x-rol-prueba', 'desconocido')
      .expect(403);
    expect(subirImagen).not.toHaveBeenCalled();
  });

  it('pagina con orden estable y excluye recursos inactivos, con 404 para detalle no disponible', async () => {
    const primera = await cargar().expect(201);
    const segunda = await cargar().expect(201);
    const primero = primera.body as Recurso;
    const segundo = segunda.body as Recurso;
    await prisma.recursoMultimedia.updateMany({
      where: { id_usuario_registrador: usuarios[0] },
      data: { creado_en: new Date('2099-01-01') },
    });
    const pagina = await request(app.getHttpServer())
      .get(base + '?pagina=2&limite=1')
      .set('x-rol-prueba', 'editor')
      .expect(200);
    const esperado = [
      primero.id_recurso_multimedia,
      segundo.id_recurso_multimedia,
    ].sort()[1];
    expect(pagina.body).toMatchObject({
      pagina: 2,
      total: baseTotal + 2,
      elementos: [{ id_recurso_multimedia: esperado }],
    });
    await prisma.recursoMultimedia.update({
      where: { id_recurso_multimedia: primero.id_recurso_multimedia },
      data: { activo: false },
    });
    await request(app.getHttpServer())
      .get(`${base}/${primero.id_recurso_multimedia}`)
      .set('x-rol-prueba', 'editor')
      .expect(404);
    await request(app.getHttpServer())
      .get(`${base}/${randomUUID()}`)
      .set('x-rol-prueba', 'editor')
      .expect(404);
    const fuera = await request(app.getHttpServer())
      .get(base + '?pagina=999999&limite=1')
      .set('x-rol-prueba', 'editor')
      .expect(200);
    expect(fuera.body).toMatchObject({ total: baseTotal + 1, elementos: [] });
  });

  it('rechaza UUID, parámetros desconocidos, repetidos y paginación inválida', async () => {
    for (const consulta of [
      'pagina=0',
      'limite=101',
      'pagina=1.5',
      'pagina=1&pagina=2',
      'limite=',
      'otro=1',
      'pagina=1000000',
    ]) {
      await request(app.getHttpServer())
        .get(`${base}?${consulta}`)
        .set('x-rol-prueba', 'editor')
        .expect(400);
    }
    await request(app.getHttpServer())
      .get(base + '/invalido')
      .set('x-rol-prueba', 'editor')
      .expect(400);
  });

  it('conserva la ruta de validación sin crear recursos ni contactar Cloudinary', async () => {
    const respuesta = await request(app.getHttpServer())
      .post(base + '/validar')
      .set('x-rol-prueba', 'editor')
      .attach('archivo', png, { filename: 'a.png', contentType: 'image/png' })
      .expect(200);
    expect(respuesta.body).toMatchObject({
      valida: true,
      formato: 'png',
      ancho_px: 1280,
      alto_px: 720,
    });
    expect(subirImagen).not.toHaveBeenCalled();
  });

  it('no registra archivos cuando falla el proveedor', async () => {
    subirImagen.mockRejectedValueOnce(new BadGatewayException());
    await cargar().expect(502);
    expect(
      await prisma.recursoMultimedia.count({
        where: { id_usuario_registrador: usuarios[0] },
      }),
    ).toBe(0);
  });

  it('intenta retirar la carga si falla PostgreSQL', async () => {
    const transaccion = prisma.$transaction.bind(prisma);
    const crear = jest
      .spyOn(prisma, '$transaction')
      .mockImplementationOnce(transaccion)
      .mockRejectedValueOnce(new Error('Fallo de prueba'));
    try {
      await cargar().expect(500);
      expect(limpiarCargaFallida).not.toHaveBeenCalled();
      expect(
        await prisma.operacionMultimedia.count({
          where: { id_usuario: usuarios[0], estado: 'limpieza_pendiente' },
        }),
      ).toBe(1);
      expect(
        await prisma.recursoMultimedia.count({
          where: { id_usuario_registrador: usuarios[0] },
        }),
      ).toBe(0);
    } finally {
      crear.mockRestore();
    }
  });

  it('rechaza y retira cargas con metadatos o URL remotos inconsistentes', async () => {
    for (const cambios of [
      { width: 1 },
      { secure_url: 'http://res.cloudinary.com/invalida' },
      { secure_url: 'no-es-url' },
      { format: 'gif' },
    ]) {
      const resultado = {
        ...(await subirImagen(
          png,
          `portal-noticias/editorial/${randomUUID()}`,
        )),
        ...cambios,
      };
      subirImagen.mockImplementationOnce(async (_buffer, id) => ({
        ...resultado,
        public_id: id,
      }));
      await cargar().expect(502);
      expect(limpiarCargaFallida).not.toHaveBeenCalled();
    }
    expect(
      await prisma.recursoMultimedia.count({
        where: { id_usuario_registrador: usuarios[0] },
      }),
    ).toBe(0);
  });
});
