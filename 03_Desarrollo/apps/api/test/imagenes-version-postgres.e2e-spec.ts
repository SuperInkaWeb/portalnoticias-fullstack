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
import type { Prisma } from '../src/generado/prisma/client';

const conPostgres =
  process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;
type Noticia = {
  id_noticia: string;
  versiones: { id_version_noticia: string }[];
};
type Uso = {
  id_recurso_multimedia: string;
  funcion: string;
  texto_alternativo: string;
  credito: string;
  pie: string | null;
  orden: number | null;
};
type Respuesta = { id_version_noticia: string; imagenes: Uso[] };

conPostgres('Día 12 - imágenes por versión con PostgreSQL', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const editores = [randomUUID(), randomUUID()];
  const recursos = Array.from({ length: 12 }, () => randomUUID());
  const imagen = (indice = 0, funcion = 'portada', extra: object = {}) => ({
    id_recurso_multimedia: recursos[indice],
    funcion,
    texto_alternativo: '  Descripción accesible  ',
    credito: '  Fotografía: autora original  ',
    pie: '  Pie editorial  ',
    ...extra,
  });
  const ruta = (n: Noticia, version = n.versiones[0].id_version_noticia) =>
    `/api/noticias/${n.id_noticia}/versiones/${version}/imagenes`;
  const guardar = (
    n: Noticia,
    imagenes: object[],
    token = 'editor',
    version?: string,
  ) =>
    request(app.getHttpServer())
      .put(ruta(n, version))
      .set('x-cuenta-prueba', token)
      .send({ imagenes });
  const crear = async (token = 'editor'): Promise<Noticia> => {
    const respuesta = await request(app.getHttpServer())
      .post('/api/noticias/borradores')
      .set('x-cuenta-prueba', token)
      .send({ titulo: 'Multimedia ' + randomUUID() })
      .expect(201);
    return respuesta.body as Noticia;
  };
  const consultar = async (
    n: Noticia,
    version?: string,
  ): Promise<Respuesta> => {
    const respuesta = await request(app.getHttpServer())
      .get(ruta(n, version))
      .set('x-cuenta-prueba', 'editor')
      .expect(200);
    return respuesta.body as Respuesta;
  };
  const limpiar = async () => {
    const propias = { id_usuario_editor: { in: editores } };
    await prisma.noticia.updateMany({
      where: propias,
      data: { id_version_publica: null },
    });
    await prisma.usoRecursoVersion.deleteMany({
      where: { version: { noticia: propias } },
    });
    await prisma.eventoHistorial.deleteMany({
      where: { id_usuario_actor: { in: editores } },
    });
    await prisma.versionNoticia.deleteMany({ where: { noticia: propias } });
    await prisma.noticia.deleteMany({ where: propias });
  };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [NoticiasModule] })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (_emisor: string, _sujeto: string, token: string) => ({
          id_usuario: token === 'otro' ? editores[1] : editores[0],
          nombre: 'Prueba imágenes por versión',
          rol: ['editor', 'otro'].includes(token) ? 'editor' : token,
        }),
      })
      .compile();
    prisma = modulo.get(PrismaService);
    const rol = await prisma.rol.findUniqueOrThrow({
      where: { codigo: 'editor' },
    });
    await prisma.usuario.createMany({
      data: editores.map((id_usuario) => ({
        id_usuario,
        id_rol: rol.id_rol,
        nombre_usuario: 'Prueba día 12 versiones',
        activo: true,
      })),
    });
    await prisma.recursoMultimedia.createMany({
      data: recursos.map((id_recurso_multimedia) => ({
        id_recurso_multimedia,
        id_usuario_registrador: editores[0],
        tipo: 'imagen',
        proveedor: 'cloudinary',
        espacio_proveedor: 'prueba-sin-carga-externa',
        identificador_externo: randomUUID(),
        ubicacion: 'https://res.cloudinary.com/prueba/image/upload/fixture.png',
        formato: 'png',
        tamano_bytes: 51205,
        ancho_px: 1200,
        alto_px: 675,
        credito_origen: 'Crédito original compartido',
      })),
    });
    app = modulo.createNestApplication();
    app.useLogger(false);
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const token = req.header('x-cuenta-prueba');
      if (token)
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: token,
            idTokenClaims: { iss: 'https://prueba.invalid/', sub: token },
          },
        });
      next();
    });
    configurarApi(app);
    await app.init();
  });
  beforeEach(async () => {
    await limpiar();
    await prisma.usuario.updateMany({
      where: { id_usuario: { in: editores } },
      data: { activo: true },
    });
    await prisma.recursoMultimedia.updateMany({
      where: { id_recurso_multimedia: { in: recursos } },
      data: {
        id_usuario_registrador: editores[0],
        activo: true,
        tipo: 'imagen',
        proveedor: 'cloudinary',
        formato: 'png',
        tamano_bytes: 51205,
        ancho_px: 1200,
        alto_px: 675,
      },
    });
  });
  afterAll(async () => {
    try {
      await limpiar();
      await prisma.recursoMultimedia.deleteMany({
        where: { id_recurso_multimedia: { in: recursos } },
      });
      await prisma.usuario.deleteMany({
        where: { id_usuario: { in: editores } },
      });
    } finally {
      await app.close();
    }
  });

  it('asocia una imagen propia, conserva el crédito original y devuelve metadatos por versión', async () => {
    const noticia = await crear();
    const guardado = await guardar(noticia, [imagen()]).expect(200);
    expect((guardado.body as Respuesta).imagenes).toHaveLength(1);
    expect((guardado.body as Respuesta).imagenes[0]).toMatchObject({
      id_recurso_multimedia: recursos[0],
      funcion: 'portada',
      texto_alternativo: 'Descripción accesible',
      credito: 'Fotografía: autora original',
      pie: 'Pie editorial',
      recurso: {
        id_usuario_registrador: editores[0],
        credito_origen: 'Crédito original compartido',
      },
    });
    expect(await consultar(noticia)).toEqual(guardado.body);
    const detalle = await request(app.getHttpServer())
      .get(`/api/noticias/${noticia.id_noticia}`)
      .set('x-cuenta-prueba', 'editor')
      .expect(200);
    expect(
      (detalle.body as { versiones: { usos_multimedia: Uso[] }[] }).versiones[0]
        .usos_multimedia,
    ).toEqual((guardado.body as Respuesta).imagenes);
    const evento = await prisma.eventoHistorial.findFirstOrThrow({
      where: {
        id_noticia: noticia.id_noticia,
        accion: 'imagenes_version_guardadas',
      },
    });
    expect(evento.detalle).toMatchObject({
      imagenes_antes: [],
      imagenes_despues: [{ credito: 'Fotografía: autora original' }],
    });
  });

  it('impide asociar una imagen ajena y conserva usos anteriores a la separación', async () => {
    const noticia = await crear();
    await prisma.recursoMultimedia.update({
      where: { id_recurso_multimedia: recursos[0] },
      data: { id_usuario_registrador: editores[1] },
    });
    await guardar(noticia, [imagen()]).expect(400);
    expect((await consultar(noticia)).imagenes).toEqual([]);
    // Representa una asociación histórica de la biblioteca que antes era compartida.
    await prisma.usoRecursoVersion.create({
      data: {
        id_version_noticia: noticia.versiones[0].id_version_noticia,
        id_recurso_multimedia: recursos[0],
        funcion: 'portada',
        texto_alternativo: 'Anterior',
        credito: 'Crédito conservado',
      },
    });
    await guardar(noticia, [imagen()]).expect(200);
    expect((await consultar(noticia)).imagenes[0].id_recurso_multimedia).toBe(
      recursos[0],
    );
    const otra = await crear();
    await guardar(otra, [imagen()]).expect(400);
    await guardar(noticia, []).expect(200);
    await guardar(noticia, [imagen()]).expect(400);
  });

  it('reemplaza la portada, permite usar el mismo recurso en contenido y conserva la biblioteca al desvincular', async () => {
    const noticia = await crear();
    await guardar(noticia, [imagen()]).expect(200);
    await guardar(noticia, [
      imagen(1),
      imagen(1, 'contenido', { pie: null }),
    ]).expect(200);
    const lectura = await consultar(noticia);
    expect(lectura.imagenes).toHaveLength(2);
    expect(
      lectura.imagenes.filter((i) => i.funcion === 'portada'),
    ).toHaveLength(1);
    expect(
      lectura.imagenes.every((i) => i.id_recurso_multimedia === recursos[1]),
    ).toBe(true);
    await guardar(noticia, []).expect(200);
    expect((await consultar(noticia)).imagenes).toEqual([]);
    expect(
      await prisma.recursoMultimedia.count({
        where: { id_recurso_multimedia: { in: recursos } },
      }),
    ).toBe(12);
  });

  it.each([
    { ancho_px: 1199, alto_px: 675 },
    { ancho_px: 1200, alto_px: 674 },
  ])(
    'rechaza portada insuficiente %j y permite esa imagen en contenido',
    async (dimensiones) => {
      const noticia = await crear();
      await prisma.recursoMultimedia.update({
        where: { id_recurso_multimedia: recursos[0] },
        data: dimensiones,
      });
      await guardar(noticia, [imagen()]).expect(400);
      await guardar(noticia, [imagen(0, 'contenido')]).expect(200);
    },
  );

  it('rechaza dos portadas, imágenes repetidas, recursos inexistentes, inactivos, vídeos y metadatos inválidos', async () => {
    const noticia = await crear();
    await guardar(noticia, [imagen()]).expect(200);
    const anterior = await consultar(noticia);
    for (const seleccion of [
      [imagen(), imagen(1)],
      [imagen(), imagen()],
      [imagen(0, 'portada', { id_recurso_multimedia: randomUUID() })],
    ]) {
      await guardar(noticia, seleccion).expect(400);
    }
    for (const cambio of [
      { activo: false },
      { tipo: 'video', proveedor: 'youtube' },
      { formato: 'gif' },
      { tamano_bytes: 2000001 },
      { ancho_px: 0 },
    ]) {
      await prisma.recursoMultimedia.update({
        where: { id_recurso_multimedia: recursos[1] },
        data: {
          activo: true,
          tipo: 'imagen',
          proveedor: 'cloudinary',
          formato: 'png',
          tamano_bytes: 51205,
          ancho_px: 1200,
          ...cambio,
        },
      });
      await guardar(noticia, [imagen(1)]).expect(400);
    }
    expect(await consultar(noticia)).toEqual(anterior);
    expect(
      await prisma.eventoHistorial.count({
        where: {
          id_noticia: noticia.id_noticia,
          accion: 'imagenes_version_guardadas',
        },
      }),
    ).toBe(1);
  });

  it('exige texto alternativo y crédito válidos y rechaza cuerpos desconocidos, nulos o sobredimensionados', async () => {
    const noticia = await crear();
    for (const cambio of [
      { texto_alternativo: '' },
      { texto_alternativo: ' ' },
      { credito: null },
      { credito: ' ' },
      { texto_alternativo: 'a'.repeat(1001) },
      { credito: 'a'.repeat(501) },
      { pie: 'a'.repeat(2001) },
      { id_recurso_multimedia: 'invalido' },
      { funcion: 'video_principal' },
      { orden: 0 },
      { orden: null },
      { orden: 2147483648 },
      { campo_extra: true },
    ]) {
      await guardar(noticia, [imagen(0, 'contenido', cambio)]).expect(400);
    }
    for (const cuerpo of [
      {},
      { imagenes: null },
      { imagenes: [null] },
      { imagenes: {} },
      { imagenes: [], otro: true },
      { imagenes: Array.from({ length: 101 }, () => imagen()) },
    ]) {
      await request(app.getHttpServer())
        .put(ruta(noticia))
        .set('x-cuenta-prueba', 'editor')
        .send(cuerpo)
        .expect(400);
    }
    expect((await consultar(noticia)).imagenes).toEqual([]);
  });

  it('acepta los límites exactos de metadatos y créditos Unicode con pie opcional', async () => {
    const noticia = await crear();
    await guardar(noticia, [
      imagen(0, 'contenido', {
        texto_alternativo: 'á'.repeat(1000),
        credito: '🙂'.repeat(500),
        pie: 'ñ'.repeat(2000),
      }),
    ]).expect(200);
    const sinPie = imagen(0, 'contenido');
    delete (sinPie as { pie?: string }).pie;
    await guardar(noticia, [sinPie]).expect(200);
    expect((await consultar(noticia)).imagenes[0].pie).toBeNull();
  });

  it('permite ordenar y reordenar una galería y elegir su portada entre las imágenes seleccionadas', async () => {
    const noticia = await crear();
    await prisma.versionNoticia.update({
      where: { id_version_noticia: noticia.versiones[0].id_version_noticia },
      data: { formato: 'galeria' },
    });
    await guardar(noticia, [
      imagen(),
      imagen(0, 'galeria', { orden: 1 }),
      imagen(1, 'galeria', { orden: 2 }),
    ]).expect(200);
    await guardar(noticia, [
      imagen(1),
      imagen(0, 'galeria', { orden: 2 }),
      imagen(1, 'galeria', { orden: 1 }),
    ]).expect(200);
    const galeria = (await consultar(noticia)).imagenes.filter(
      (i) => i.funcion === 'galeria',
    );
    expect(galeria.map((i) => i.id_recurso_multimedia)).toEqual([
      recursos[1],
      recursos[0],
    ]);
    await guardar(noticia, [
      imagen(2),
      imagen(0, 'galeria', { orden: 1 }),
      imagen(1, 'galeria', { orden: 2 }),
    ]).expect(400);
  });

  it('limita la galería a diez imágenes y exige posiciones positivas y distintas', async () => {
    const noticia = await crear();
    const galeria = Array.from({ length: 10 }, (_, i) =>
      imagen(i, 'galeria', { orden: i + 1 }),
    );
    await guardar(noticia, galeria).expect(200);
    await guardar(noticia, [
      ...galeria,
      imagen(10, 'galeria', { orden: 11 }),
    ]).expect(400);
    await guardar(noticia, [imagen(0, 'galeria')]).expect(400);
    await guardar(noticia, [
      imagen(0, 'galeria', { orden: 1 }),
      imagen(1, 'galeria', { orden: 1 }),
    ]).expect(400);
    // Guardar un borrador incompleto es válido; el mínimo de dos corresponde al envío editorial.
    await guardar(noticia, [imagen(0, 'galeria', { orden: 1 })]).expect(200);
  });

  it('protege sesiones, roles, noticias ajenas, papelera y UUID de rutas', async () => {
    const noticia = await crear();
    await request(app.getHttpServer())
      .put(ruta(noticia))
      .send({ imagenes: [] })
      .expect(401);
    await request(app.getHttpServer()).get(ruta(noticia)).expect(401);
    for (const rol of ['supervisor', 'superadmin']) {
      await guardar(noticia, [], rol).expect(403);
      await request(app.getHttpServer())
        .get(ruta(noticia))
        .set('x-cuenta-prueba', rol)
        .expect(403);
    }
    await guardar(noticia, [], 'otro').expect(404);
    await request(app.getHttpServer())
      .get(ruta(noticia))
      .set('x-cuenta-prueba', 'otro')
      .expect(404);
    await guardar(noticia, [], 'editor', randomUUID()).expect(404);
    await request(app.getHttpServer())
      .put(`/api/noticias/invalido/versiones/${randomUUID()}/imagenes`)
      .set('x-cuenta-prueba', 'editor')
      .send({ imagenes: [] })
      .expect(400);
    await prisma.noticia.update({
      where: { id_noticia: noticia.id_noticia },
      data: { enviada_papelera_en: new Date() },
    });
    await guardar(noticia, []).expect(404);
    await request(app.getHttpServer())
      .get(ruta(noticia))
      .set('x-cuenta-prueba', 'editor')
      .expect(404);
  });

  it.each(['pendiente_aprobacion', 'aprobada', 'programada'])(
    'bloquea la escritura de una versión %s',
    async (estado_trabajo) => {
      const noticia = await crear();
      await guardar(noticia, [imagen()]).expect(200);
      const anterior = await consultar(noticia);
      await prisma.versionNoticia.update({
        where: { id_version_noticia: noticia.versiones[0].id_version_noticia },
        data: { estado_trabajo },
      });
      await guardar(noticia, [imagen(1)]).expect(409);
      expect(await consultar(noticia)).toEqual(anterior);
    },
  );

  it('permite corregir una versión devuelta y vuelve a comprobar que la cuenta siga activa', async () => {
    const noticia = await crear();
    await prisma.versionNoticia.update({
      where: { id_version_noticia: noticia.versiones[0].id_version_noticia },
      data: { estado_trabajo: 'devuelta' },
    });
    await guardar(noticia, [imagen()]).expect(200);
    await prisma.usuario.update({
      where: { id_usuario: editores[0] },
      data: { activo: false },
    });
    await guardar(noticia, []).expect(403);
  });

  it('conserva metadatos de versiones anteriores y de otra noticia al reutilizar la imagen', async () => {
    const noticia = await crear();
    const otra = await crear();
    await guardar(noticia, [imagen()]).expect(200);
    await guardar(otra, [
      imagen(0, 'contenido', { credito: 'Otro crédito editorial' }),
    ]).expect(200);
    const antigua = noticia.versiones[0].id_version_noticia;
    const anterior = await consultar(noticia);
    const nueva = await prisma.versionNoticia.create({
      data: { id_noticia: noticia.id_noticia, numero: 2, titulo: 'Corrección' },
    });
    await prisma.noticia.update({
      where: { id_noticia: noticia.id_noticia },
      data: { id_version_publica: antigua, estado_publicacion: 'publicada' },
    });
    await guardar(
      noticia,
      [imagen(0, 'portada', { credito: 'Crédito de corrección', pie: null })],
      'editor',
      nueva.id_version_noticia,
    ).expect(200);
    expect(await consultar(noticia, antigua)).toEqual(anterior);
    expect((await consultar(otra)).imagenes[0].credito).toBe(
      'Otro crédito editorial',
    );
    await guardar(noticia, [], 'editor', antigua).expect(409);
    expect(
      (
        await prisma.noticia.findUniqueOrThrow({
          where: { id_noticia: noticia.id_noticia },
        })
      ).id_version_publica,
    ).toBe(antigua);
  });

  it('impide modificar una versión pública aunque se marque como borrador', async () => {
    const noticia = await crear();
    await prisma.noticia.update({
      where: { id_noticia: noticia.id_noticia },
      data: { id_version_publica: noticia.versiones[0].id_version_noticia },
    });
    await guardar(noticia, [imagen()]).expect(409);
  });

  it('serializa cambios concurrentes y conserva una sola portada', async () => {
    const noticia = await crear();
    const resultados = await Promise.all([
      guardar(noticia, [imagen(0)]),
      guardar(noticia, [imagen(1)]),
    ]);
    expect(resultados.map((r) => r.status)).toEqual([200, 200]);
    const lectura = await consultar(noticia);
    expect(lectura.imagenes).toHaveLength(1);
    expect([recursos[0], recursos[1]]).toContain(
      lectura.imagenes[0].id_recurso_multimedia,
    );
    expect(
      await prisma.eventoHistorial.count({
        where: {
          id_noticia: noticia.id_noticia,
          accion: 'imagenes_version_guardadas',
        },
      }),
    ).toBe(2);
  });

  it('acepta UUID válidos en mayúsculas sin confundir la versión o el recurso', async () => {
    const noticia = await crear();
    await guardar(
      noticia,
      [
        imagen(0, 'portada', {
          id_recurso_multimedia: recursos[0].toUpperCase(),
        }),
      ],
      'editor',
      noticia.versiones[0].id_version_noticia.toUpperCase(),
    ).expect(200);
    expect((await consultar(noticia)).imagenes[0].id_recurso_multimedia).toBe(
      recursos[0],
    );
  });

  it('revierte asociaciones y fechas si falla la auditoría después de reemplazar los usos', async () => {
    const noticia = await crear();
    await guardar(noticia, [imagen()]).expect(200);
    const anterior = await consultar(noticia);
    const estado = await prisma.noticia.findUniqueOrThrow({
      where: { id_noticia: noticia.id_noticia },
    });
    const original = prisma.$transaction.bind(
      prisma,
    ) as typeof prisma.$transaction;
    const ejecutar = (
      operacion: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ): Promise<unknown> =>
      original(async (tx: Prisma.TransactionClient) => {
        const evento = jest
          .spyOn(tx.eventoHistorial, 'create')
          .mockRejectedValueOnce(new Error('Fallo de auditoría de prueba'));
        try {
          return await operacion(tx);
        } finally {
          evento.mockRestore();
        }
      });
    const transaccion = jest
      .spyOn(prisma, '$transaction')
      .mockImplementationOnce(ejecutar);
    try {
      await guardar(noticia, [imagen(1)]).expect(500);
    } finally {
      transaccion.mockRestore();
    }
    expect(await consultar(noticia)).toEqual(anterior);
    expect(
      (
        await prisma.noticia.findUniqueOrThrow({
          where: { id_noticia: noticia.id_noticia },
        })
      ).actualizada_en,
    ).toEqual(estado.actualizada_en);
    expect(
      await prisma.eventoHistorial.count({
        where: {
          id_noticia: noticia.id_noticia,
          accion: 'imagenes_version_guardadas',
        },
      }),
    ).toBe(1);
  });

  it('PostgreSQL impide borrar físicamente un recurso asociado', async () => {
    const noticia = await crear();
    await guardar(noticia, [imagen()]).expect(200);
    await expect(
      prisma.recursoMultimedia.delete({
        where: { id_recurso_multimedia: recursos[0] },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
    expect((await consultar(noticia)).imagenes).toHaveLength(1);
  });
});
