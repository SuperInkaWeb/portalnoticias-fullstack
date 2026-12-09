import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { UsuariosModule } from '../src/usuarios/usuarios.module';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';

const conPostgres =
  process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;

conPostgres('Desactivación de usuarios con sesiones reales del portal', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let acceso: AccesoService;
  let idNoticia: string;
  const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const roles = ['superadmin', 'superadmin', 'editor', 'supervisor'];
  const emisor = 'https://pruebas.invalid/' + randomUUID() + '/';
  const tokens = ids.map(() => randomUUID());

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [UsuariosModule],
    }).compile();
    prisma = modulo.get(PrismaService);
    acceso = modulo.get(AccesoService);
    for (const [indice, id_usuario] of ids.entries()) {
      const rol = await prisma.rol.findUniqueOrThrow({
        where: { codigo: roles[indice] },
      });
      await prisma.usuario.create({
        data: {
          id_usuario,
          id_rol: rol.id_rol,
          nombre_usuario: 'Prueba desactivación',
          activo: true,
          identidades: {
            create: { emisor, sujeto: id_usuario, conexion: 'google-oauth2' },
          },
        },
      });
      await acceso.registrarSesion(emisor, id_usuario, tokens[indice]);
    }
    await acceso.registrarSesion(emisor, ids[2], randomUUID());
    const identidadAlternativa = await prisma.identidadAcceso.create({
      data: {
        emisor,
        sujeto: 'auth0|' + ids[2],
        conexion: 'Username-Password-Authentication',
        id_usuario: ids[2],
      },
    });
    await acceso.registrarSesion(
      emisor,
      identidadAlternativa.sujeto,
      randomUUID(),
    );
    const noticia = await prisma.noticia.create({
      data: {
        id_usuario_editor: ids[2],
        slug: 'prueba-desactivacion-' + randomUUID(),
        versiones: {
          create: { numero: 1, titulo: 'Contenido que se conserva' },
        },
      },
    });
    idNoticia = noticia.id_noticia;
    app = modulo.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const indice = Number(req.header('x-cuenta-prueba'));
      if (Number.isInteger(indice) && ids[indice])
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: tokens[indice],
            idTokenClaims: { iss: emisor, sub: ids[indice] },
          },
        });
      next();
    });
    configurarApi(app);
    await app.init();
  });

  afterAll(async () => {
    try {
      await prisma.eventoHistorial.deleteMany({
        where: { id_usuario_actor: { in: ids } },
      });
      await prisma.versionNoticia.deleteMany({
        where: { id_noticia: idNoticia },
      });
      await prisma.noticia.deleteMany({ where: { id_noticia: idNoticia } });
      await prisma.sesionUsuario.deleteMany({
        where: { id_usuario: { in: ids } },
      });
      await prisma.identidadAcceso.deleteMany({
        where: { id_usuario: { in: ids } },
      });
      await prisma.usuario.deleteMany({ where: { id_usuario: { in: ids } } });
    } finally {
      await app.close();
    }
  });

  it('exige sesión y rol Superadmin', async () => {
    const ruta = '/api/usuarios/' + ids[2] + '/desactivar';
    await request(app.getHttpServer()).patch(ruta).expect(401);
    for (const cuenta of ['2', '3']) {
      await request(app.getHttpServer())
        .patch(ruta)
        .set('x-cuenta-prueba', cuenta)
        .expect(403);
    }
    await request(app.getHttpServer())
      .patch('/api/usuarios/incorrecto/desactivar')
      .set('x-cuenta-prueba', '0')
      .expect(400);
    await request(app.getHttpServer())
      .patch('/api/usuarios/' + randomUUID() + '/desactivar')
      .set('x-cuenta-prueba', '0')
      .expect(404);
  });

  it('corta todas las sesiones en la siguiente petición y conserva contenido e identidades', async () => {
    await request(app.getHttpServer())
      .get('/api/auth/sesion')
      .set('x-cuenta-prueba', '2')
      .expect(200);
    await request(app.getHttpServer())
      .patch('/api/usuarios/' + ids[2] + '/desactivar')
      .set('x-cuenta-prueba', '0')
      .expect(200)
      .expect({ id_usuario: ids[2], activo: false, sesiones_revocadas: 3 });
    await request(app.getHttpServer())
      .get('/api/auth/sesion')
      .set('x-cuenta-prueba', '2')
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/auth/sesion')
      .set('x-cuenta-prueba', '3')
      .expect(200);
    expect(
      await prisma.sesionUsuario.count({
        where: { id_usuario: ids[2], revocada_en: null },
      }),
    ).toBe(0);
    expect(
      await prisma.noticia.count({ where: { id_noticia: idNoticia } }),
    ).toBe(1);
    expect(
      await prisma.versionNoticia.findFirst({
        where: { id_noticia: idNoticia },
      }),
    ).toMatchObject({ titulo: 'Contenido que se conserva' });
    expect(
      await prisma.identidadAcceso.count({
        where: { id_usuario: ids[2], activa: true },
      }),
    ).toBe(2);
    expect(
      await prisma.eventoHistorial.count({
        where: { id_elemento: ids[2], accion: 'usuario_desactivado' },
      }),
    ).toBe(1);
    await request(app.getHttpServer())
      .patch('/api/usuarios/' + ids[2] + '/desactivar')
      .set('x-cuenta-prueba', '0')
      .expect(200)
      .expect({ id_usuario: ids[2], activo: false, sesiones_revocadas: 0 });
    expect(
      await prisma.eventoHistorial.count({ where: { id_elemento: ids[2] } }),
    ).toBe(1);
    await acceso.registrarSesion(emisor, ids[2], randomUUID());
    expect(
      await prisma.sesionUsuario.count({ where: { id_usuario: ids[2] } }),
    ).toBe(3);
  });

  it('conserva el bloqueo si se inicia una sesión al mismo tiempo que se desactiva', async () => {
    await Promise.all([
      acceso.registrarSesion(emisor, ids[3], randomUUID()),
      request(app.getHttpServer())
        .patch('/api/usuarios/' + ids[3] + '/desactivar')
        .set('x-cuenta-prueba', '0')
        .expect(200),
    ]);
    expect(
      await prisma.sesionUsuario.count({
        where: { id_usuario: ids[3], revocada_en: null },
      }),
    ).toBe(0);
    await request(app.getHttpServer())
      .get('/api/auth/sesion')
      .set('x-cuenta-prueba', '3')
      .expect(403);
  });

  it('permite retirar a un Superadmin cuando hay otros y bloquea su sesión', async () => {
    await request(app.getHttpServer())
      .patch('/api/usuarios/' + ids[1] + '/desactivar')
      .set('x-cuenta-prueba', '0')
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/auth/sesion')
      .set('x-cuenta-prueba', '1')
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/auth/sesion')
      .set('x-cuenta-prueba', '0')
      .expect(200);
  });
});
