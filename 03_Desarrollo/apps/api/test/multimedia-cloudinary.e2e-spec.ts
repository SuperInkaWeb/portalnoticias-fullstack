import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import 'express-openid-connect';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import sharp from 'sharp';
import { MultimediaModule } from '../src/multimedia/multimedia.module';
import { NoticiasModule } from '../src/noticias/noticias.module';
import { CloudinaryService } from '../src/multimedia/cloudinary.service';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';

// Esta prueba sí sube archivos y los retira. Solo se ejecuta de forma explícita.
const conCloudinary =
  process.env.PRUEBAS_CLOUDINARY === '1' && process.env.PRUEBAS_POSTGRES === '1'
    ? describe
    : describe.skip;

conCloudinary('Día 12 - Cloudinary y PostgreSQL reales', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let cloudinary: CloudinaryService;
  const usuario = randomUUID();

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [MultimediaModule, NoticiasModule],
    })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: () => ({
          id_usuario: usuario,
          nombre: 'Prueba Cloudinary real',
          rol: 'editor',
        }),
      })
      .compile();
    prisma = modulo.get(PrismaService);
    cloudinary = modulo.get(CloudinaryService);
    const rol = await prisma.rol.findUniqueOrThrow({
      where: { codigo: 'editor' },
    });
    await prisma.usuario.create({
      data: {
        id_usuario: usuario,
        id_rol: rol.id_rol,
        nombre_usuario: 'Prueba Cloudinary real',
        activo: true,
      },
    });
    app = modulo.createNestApplication();
    app.useLogger(false);
    app.use((req: Request, _res: Response, next: NextFunction) => {
      Object.assign(req, {
        oidc: {
          isAuthenticated: () => true,
          idToken: 'solo-prueba',
          idTokenClaims: { iss: 'https://prueba.invalid/', sub: usuario },
        },
      });
      next();
    });
    configurarApi(app);
    await app.init();
  });

  afterAll(async () => {
    try {
      const propias = { id_usuario_editor: usuario };
      await prisma.usoRecursoVersion.deleteMany({
        where: { version: { noticia: propias } },
      });
      await prisma.eventoHistorial.deleteMany({
        where: { id_usuario_actor: usuario },
      });
      await prisma.versionNoticia.deleteMany({ where: { noticia: propias } });
      await prisma.noticia.deleteMany({ where: propias });
      const recursos = await prisma.recursoMultimedia.findMany({
        where: { id_usuario_registrador: usuario },
      });
      for (const recurso of recursos) {
        await cloudinary.eliminarCargaReciente(recurso.identificador_externo);
        await prisma.recursoMultimedia.delete({
          where: { id_recurso_multimedia: recurso.id_recurso_multimedia },
        });
      }
      await prisma.usuario.deleteMany({ where: { id_usuario: usuario } });
    } finally {
      if (app) await app.close();
      else await prisma.$disconnect();
    }
  });

  it.each(['jpeg', 'png', 'webp'] as const)(
    'sube %s, asocia una portada a un borrador, recupera y entrega los bytes reales',
    async (formato) => {
      const buffer = await sharp({
        create: {
          width: 1200,
          height: 675,
          channels: 3,
          background: '#17385c',
        },
      })
        .toFormat(formato)
        .toBuffer();
      const respuesta = await request(app.getHttpServer())
        .post('/api/multimedia/imagenes')
        .field('credito_origen', 'Imagen sintética de prueba del portal')
        .attach('archivo', buffer, {
          filename: `prueba.${formato}`,
          contentType: `image/${formato}`,
        })
        .expect(201);
      const recurso = respuesta.body as {
        id_recurso_multimedia: string;
        ubicacion: string;
        identificador_externo: string;
      };
      expect(respuesta.body).toMatchObject({
        formato,
        ancho_px: 1200,
        alto_px: 675,
        tamano_bytes: buffer.length,
        id_usuario_registrador: usuario,
      });
      const lectura = await request(app.getHttpServer())
        .get(`/api/multimedia/imagenes/${recurso.id_recurso_multimedia}`)
        .expect(200);
      expect(lectura.body).toEqual(respuesta.body);
      const creada = await request(app.getHttpServer())
        .post('/api/noticias/borradores')
        .send({ titulo: `Prueba real multimedia ${formato}` })
        .expect(201);
      const noticia = creada.body as {
        id_noticia: string;
        versiones: { id_version_noticia: string }[];
      };
      const rutaVersion = `/api/noticias/${noticia.id_noticia}/versiones/${noticia.versiones[0].id_version_noticia}/imagenes`;
      const asociada = await request(app.getHttpServer())
        .put(rutaVersion)
        .send({
          imagenes: [
            {
              id_recurso_multimedia: recurso.id_recurso_multimedia,
              funcion: 'portada',
              texto_alternativo: 'Fondo azul generado para la prueba',
              credito: 'Imagen sintética de prueba',
              pie: 'Portada de prueba',
            },
          ],
        })
        .expect(200);
      expect((asociada.body as { imagenes: unknown[] }).imagenes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id_recurso_multimedia: recurso.id_recurso_multimedia,
            funcion: 'portada',
          }),
        ]),
      );
      const recuperada = await request(app.getHttpServer())
        .get(rutaVersion)
        .expect(200);
      expect(recuperada.body).toEqual(asociada.body);
      const pagina = await request(app.getHttpServer())
        .get('/api/multimedia/imagenes?limite=100')
        .expect(200);
      expect((pagina.body as { elementos: unknown[] }).elementos).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id_recurso_multimedia: recurso.id_recurso_multimedia,
          }),
        ]),
      );
      const entrega = await fetch(recurso.ubicacion, {
        signal: AbortSignal.timeout(15000),
      });
      expect(entrega.status).toBe(200);
      const descargada = Buffer.from(await entrega.arrayBuffer());
      expect(descargada).toEqual(buffer);
      expect(await sharp(descargada).metadata()).toMatchObject({
        format: formato,
        width: 1200,
        height: 675,
      });
    },
    60000,
  );
});
