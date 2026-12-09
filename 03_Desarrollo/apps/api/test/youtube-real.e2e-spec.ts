import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import 'express-openid-connect';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { NoticiasModule } from '../src/noticias/noticias.module';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';

const conYoutube =
  process.env.PRUEBAS_POSTGRES === '1' && process.env.PRUEBAS_YOUTUBE === '1'
    ? describe
    : describe.skip;

conYoutube('Día 13 - YouTube y PostgreSQL reales', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const usuario = randomUUID();
  const imagen = randomUUID();
  let firma: string;
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [NoticiasModule] })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: () => ({
          id_usuario: usuario,
          nombre: 'Prueba real YouTube',
          rol: 'editor',
        }),
      })
      .compile();
    prisma = modulo.get(PrismaService);
    const rol = await prisma.rol.findUniqueOrThrow({
      where: { codigo: 'editor' },
    });
    await prisma.usuario.create({
      data: {
        id_usuario: usuario,
        id_rol: rol.id_rol,
        nombre_usuario: 'Prueba real YouTube',
        activo: true,
      },
    });
    await prisma.recursoMultimedia.create({
      data: {
        id_recurso_multimedia: imagen,
        id_usuario_registrador: usuario,
        tipo: 'imagen',
        proveedor: 'cloudinary',
        espacio_proveedor: 'fixture-youtube',
        identificador_externo: randomUUID(),
        ubicacion:
          'https://res.cloudinary.com/fixture/image/upload/portada.png',
        formato: 'png',
        tamano_bytes: 20000,
        ancho_px: 1200,
        alto_px: 675,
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
      await prisma.versionAutor.deleteMany({
        where: { version: { noticia: propias } },
      });
      await prisma.eventoHistorial.deleteMany({
        where: { id_usuario_actor: usuario },
      });
      await prisma.versionNoticia.deleteMany({ where: { noticia: propias } });
      await prisma.noticia.deleteMany({ where: propias });
      await prisma.recursoMultimedia.deleteMany({
        where: { id_usuario_registrador: usuario },
      });
      if (firma)
        await prisma.firmaEditorial.deleteMany({
          where: { id_firma_editorial: firma },
        });
      await prisma.usuario.deleteMany({ where: { id_usuario: usuario } });
    } finally {
      if (app) await app.close();
      else await prisma.$disconnect();
    }
  });
  it('comprueba el vídeo oficial, persiste su referencia y valida el contenido de la noticia', async () => {
    const firmaCreada = await request(app.getHttpServer())
      .post('/api/noticias/firmas')
      .send({ nombre_publico_firma: 'Firma de prueba YouTube' })
      .expect(201);
    firma = (firmaCreada.body as { id_firma_editorial: string })
      .id_firma_editorial;
    const categoria = await prisma.categoria.findFirstOrThrow({
      where: { activo: true, seccion: { activo: true } },
    });
    const creada = await request(app.getHttpServer())
      .post('/api/noticias/borradores')
      .send({ titulo: 'Ejemplo de vídeo de YouTube real', formato: 'video' })
      .expect(201);
    const noticia = creada.body as {
      id_noticia: string;
      versiones: { id_version_noticia: string }[];
    };
    const guardada = await request(app.getHttpServer())
      .patch(`/api/noticias/${noticia.id_noticia}/borrador`)
      .send({
        resumen_breve: 'Vídeo de demostración oficial de YouTube Developers.',
        id_seccion: categoria.id_seccion,
        id_categoria: categoria.id_categoria,
        id_firmas_autoras: [firma],
        video_youtube_url: 'https://youtu.be/M7lc1UVf-VE',
      })
      .expect(200);
    expect(
      (
        guardada.body as {
          versiones: {
            usos_multimedia: { recurso: { identificador_externo: string } }[];
          }[];
        }
      ).versiones[0].usos_multimedia[0].recurso.identificador_externo,
    ).toBe('M7lc1UVf-VE');
    await request(app.getHttpServer())
      .put(
        `/api/noticias/${noticia.id_noticia}/versiones/${noticia.versiones[0].id_version_noticia}/imagenes`,
      )
      .send({
        imagenes: [
          {
            id_recurso_multimedia: imagen,
            funcion: 'portada',
            texto_alternativo: 'Portada sintética del ejemplo',
            credito: 'Fixture de prueba',
          },
        ],
      })
      .expect(200);
    const validacion = await request(app.getHttpServer())
      .get(`/api/noticias/${noticia.id_noticia}/validacion-contenido`)
      .expect(200);
    expect(validacion.body).toMatchObject({
      contenido_valido: true,
      errores: [],
      videos_verificados: [{ id: 'M7lc1UVf-VE' }],
    });
    await request(app.getHttpServer())
      .get(`/api/noticias/${noticia.id_noticia}`)
      .expect(200);
  }, 45000);
});
