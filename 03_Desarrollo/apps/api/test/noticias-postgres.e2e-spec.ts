import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { CatalogosModule } from '../src/catalogos/catalogos.module';
import { NoticiasModule } from '../src/noticias/noticias.module';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';

const conPostgres =
  process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;

conPostgres('Borradores con PostgreSQL', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let idSeccion: string;
  let idCategoria: string;
  const editores = [randomUUID(), randomUUID()];
  const firmas = [randomUUID(), randomUUID(), randomUUID()];
  const base = '/api/noticias';
  let idNoticia: string;
  let idVersion: string;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [NoticiasModule, CatalogosModule],
    })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (_iss: string, _sub: string, token: string) => ({
          id_usuario: token === 'otro' ? editores[1] : editores[0],
          nombre: 'Prueba',
          rol: ['supervisor', 'superadmin'].includes(token) ? token : 'editor',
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
        nombre_usuario: 'Prueba borradores',
        activo: true,
      })),
    });
    const seccion = await prisma.seccion.create({
      data: { nombre_seccion: 'Prueba borradores ' + randomUUID(), orden: 99 },
    });
    idSeccion = seccion.id_seccion;
    const categoria = await prisma.categoria.create({
      data: {
        id_seccion: idSeccion,
        nombre_categoria: 'Categoría prueba',
        orden: 1,
      },
    });
    idCategoria = categoria.id_categoria;
    await prisma.firmaEditorial.createMany({
      data: firmas.map((id_firma_editorial, i) => ({
        id_firma_editorial,
        nombre_publico_firma: 'Firma ' + (i + 1),
      })),
    });
    app = modulo.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const token = req.header('x-cuenta-prueba');
      if (token)
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: token,
            idTokenClaims: { iss: 'https://prueba.example/', sub: token },
          },
        });
      next();
    });
    configurarApi(app);
    await app.init();
  });

  afterAll(async () => {
    try {
      const propias = { id_usuario_editor: { in: editores } };
      const versiones = { noticia: propias };
      await prisma.noticia.updateMany({
        where: propias,
        data: { id_version_publica: null },
      });
      await prisma.eventoHistorial.deleteMany({ where: { noticia: propias } });
      await prisma.versionAutor.deleteMany({ where: { version: versiones } });
      await prisma.versionNoticia.deleteMany({ where: versiones });
      await prisma.noticia.deleteMany({ where: propias });
      await prisma.usuario.deleteMany({
        where: { id_usuario: { in: editores } },
      });
      await prisma.firmaEditorial.deleteMany({
        where: { id_firma_editorial: { in: firmas } },
      });
      await prisma.categoria.deleteMany({ where: { id_seccion: idSeccion } });
      await prisma.seccion.deleteMany({ where: { id_seccion: idSeccion } });
    } finally {
      await app.close();
    }
  });

  it('crea con título y guarda clasificación, fecha y hasta tres firmas por versión', async () => {
    const cuerpoLargo =
      '<p>' + 'Información de la comunidad. '.repeat(9000) + '</p>';
    const creada = await request(app.getHttpServer())
      .post(base + '/borradores')
      .set('x-cuenta-prueba', 'editor')
      .send({ titulo: '  Primer borrador  ' })
      .expect(201);
    const noticia = creada.body as {
      id_noticia: string;
      versiones: { id_version_noticia: string }[];
    };
    idNoticia = noticia.id_noticia;
    idVersion = noticia.versiones[0].id_version_noticia;
    expect(creada.body).toMatchObject({
      id_usuario_editor: editores[0],
      estado_publicacion: 'sin_publicar',
      versiones: [
        expect.objectContaining({
          titulo: 'Primer borrador',
          estado_trabajo: 'borrador',
          numero: 1,
        }),
      ],
    });
    await request(app.getHttpServer())
      .patch(base + '/' + idNoticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send({
        resumen_breve: 'Resumen',
        cuerpo_html: cuerpoLargo,
        antetitulo: 'Contexto',
        fecha_hecho: '2026-11-18',
        id_seccion: idSeccion,
        id_categoria: idCategoria,
        formato: 'nota',
        id_firmas_autoras: [firmas[2], firmas[0], firmas[1]],
      })
      .expect(200);
    const detalle = await request(app.getHttpServer())
      .get(base + '/' + idNoticia)
      .set('x-cuenta-prueba', 'editor')
      .expect(200);
    expect(detalle.body).toMatchObject({
      versiones: [
        expect.objectContaining({
          resumen_breve: 'Resumen',
          cuerpo_html: cuerpoLargo,
          id_seccion: idSeccion,
          id_categoria: idCategoria,
          fecha_hecho: '2026-11-18T00:00:00.000Z',
          autores: [
            expect.objectContaining({
              posicion: 1,
              nombre_publico_autor: 'Firma 3',
            }),
            expect.objectContaining({
              posicion: 2,
              nombre_publico_autor: 'Firma 1',
            }),
            expect.objectContaining({
              posicion: 3,
              nombre_publico_autor: 'Firma 2',
            }),
          ],
        }),
      ],
    });
    expect(
      await prisma.eventoHistorial.count({ where: { id_noticia: idNoticia } }),
    ).toBe(2);
    await prisma.firmaEditorial.update({
      where: { id_firma_editorial: firmas[2] },
      data: { nombre_publico_firma: 'Nombre cambiado' },
    });
    expect(
      await prisma.versionAutor.findFirst({
        where: { id_version_noticia: idVersion, posicion: 1 },
      }),
    ).toMatchObject({ nombre_publico_autor: 'Firma 3' });
    await request(app.getHttpServer())
      .get(base + '/borradores?pagina=1&limite=1')
      .set('x-cuenta-prueba', 'editor')
      .expect(200)
      .expect(({ body }: { body: { total: number; elementos: unknown[] } }) => {
        expect(body.total).toBe(1);
        expect(body.elementos).toHaveLength(1);
      });
  });

  it('rechaza temas ajenos y valida campos, fechas, clasificación y firmas sin guardar parcialmente', async () => {
    for (const datos of [
      { titulo: null },
      { titulo: ' ' },
      { titulo: 'x'.repeat(141) },
      { resumen_breve: 'x '.repeat(301).trim() },
      { fecha_hecho: '2026-02-30' },
      { fecha_hecho: '2026-11-18T12:00:00Z' },
      { id_seccion: null },
      { id_categoria: randomUUID() },
      { id_firmas_autoras: [firmas[0], firmas[0]] },
      { id_firmas_autoras: [...firmas, randomUUID()] },
      { id_firmas_autoras: null },
      { id_usuario_editor: editores[1] },
      { estado_trabajo: 'pendiente_aprobacion' },
      { formato: 'invalido' },
    ]) {
      await request(app.getHttpServer())
        .patch(base + '/' + idNoticia + '/borrador')
        .set('x-cuenta-prueba', 'editor')
        .send(datos)
        .expect(400);
    }
    await request(app.getHttpServer())
      .patch(base + '/' + idNoticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send({ titulo: 'No debe guardarse', id_firmas_autoras: [randomUUID()] })
      .expect(400);
    expect(
      await prisma.versionNoticia.findUnique({
        where: { id_version_noticia: idVersion },
      }),
    ).toMatchObject({ titulo: 'Primer borrador', id_categoria: idCategoria });
    for (const metodo of ['get', 'patch'] as const) {
      const ruta =
        base + '/' + idNoticia + (metodo === 'patch' ? '/borrador' : '');
      await request(app.getHttpServer())
        [metodo](ruta)
        .set('x-cuenta-prueba', 'otro')
        .send({})
        .expect(404);
    }
    await request(app.getHttpServer())
      .get(base + '/borradores')
      .set('x-cuenta-prueba', 'otro')
      .expect(200)
      .expect(({ body }: { body: { total: number } }) =>
        expect(body.total).toBe(0),
      );
    await prisma.categoria.update({
      where: { id_categoria: idCategoria },
      data: { activo: false },
    });
    await request(app.getHttpServer())
      .patch(base + '/' + idNoticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send({ resumen_breve: null, id_categoria: null, id_firmas_autoras: [] })
      .expect(200);
    await request(app.getHttpServer())
      .patch(base + '/' + idNoticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send({ id_categoria: idCategoria })
      .expect(400);
  });

  it('permite consultar pendientes y bloquea su edición, conserva la versión pública y excluye papelera', async () => {
    await prisma.versionNoticia.update({
      where: { id_version_noticia: idVersion },
      data: { estado_trabajo: 'pendiente_aprobacion' },
    });
    await request(app.getHttpServer())
      .get(base + '/' + idNoticia)
      .set('x-cuenta-prueba', 'editor')
      .expect(200);
    await request(app.getHttpServer())
      .patch(base + '/' + idNoticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send({ titulo: 'Intento' })
      .expect(409);
    await prisma.versionNoticia.update({
      where: { id_version_noticia: idVersion },
      data: { estado_trabajo: 'devuelta' },
    });
    await request(app.getHttpServer())
      .patch(base + '/' + idNoticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send({ titulo: 'Primer borrador' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(base + '/' + idNoticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send({ formato: 'video' })
      .expect(409);
    await prisma.versionNoticia.update({
      where: { id_version_noticia: idVersion },
      data: { estado_trabajo: 'cerrada' },
    });
    await prisma.noticia.update({
      where: { id_noticia: idNoticia },
      data: { estado_publicacion: 'publicada', id_version_publica: idVersion },
    });
    await prisma.versionNoticia.create({
      data: {
        id_noticia: idNoticia,
        numero: 2,
        titulo: 'Corrección autorizada',
      },
    });
    await request(app.getHttpServer())
      .patch(base + '/' + idNoticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send({ titulo: 'Corrección guardada' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(base + '/' + idNoticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send({ formato: 'video' })
      .expect(409);
    expect(
      await prisma.versionNoticia.findUnique({
        where: { id_version_noticia: idVersion },
      }),
    ).toMatchObject({ titulo: 'Primer borrador', estado_trabajo: 'cerrada' });
    await prisma.noticia.update({
      where: { id_noticia: idNoticia },
      data: { enviada_papelera_en: new Date() },
    });
    await request(app.getHttpServer())
      .get(base + '/' + idNoticia)
      .set('x-cuenta-prueba', 'editor')
      .expect(404);
    await request(app.getHttpServer())
      .get(base + '/borradores')
      .set('x-cuenta-prueba', 'editor')
      .expect(200)
      .expect(({ body }: { body: { total: number } }) =>
        expect(body.total).toBe(0),
      );
  });

  it('mantiene el límite de cinco incluso con creaciones simultáneas', async () => {
    const respuestas = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        request(app.getHttpServer())
          .post(base + '/borradores')
          .set('x-cuenta-prueba', 'otro')
          .send({ titulo: 'Simultáneo ' + i }),
      ),
    );
    expect(respuestas.filter((r) => r.status === 201)).toHaveLength(5);
    expect(respuestas.filter((r) => r.status === 409)).toHaveLength(3);
    expect(
      await prisma.noticia.count({ where: { id_usuario_editor: editores[1] } }),
    ).toBe(5);
  });

  it.each(['supervisor', 'superadmin', ''])(
    'protege las rutas frente a %s',
    async (cuenta) => {
      const estado = cuenta ? 403 : 401;
      await request(app.getHttpServer())
        .post(base + '/borradores')
        .set('x-cuenta-prueba', cuenta)
        .send({ titulo: 'Prueba' })
        .expect(estado);
      await request(app.getHttpServer())
        .get(base + '/borradores')
        .set('x-cuenta-prueba', cuenta)
        .expect(estado);
      await request(app.getHttpServer())
        .get(base + '/' + randomUUID())
        .set('x-cuenta-prueba', cuenta)
        .expect(estado);
      await request(app.getHttpServer())
        .patch(base + '/' + randomUUID() + '/borrador')
        .set('x-cuenta-prueba', cuenta)
        .send({})
        .expect(estado);
    },
  );

  it('valida creación, identificadores y paginación', async () => {
    for (const datos of [
      {},
      { titulo: null },
      { titulo: '  ' },
      { titulo: 'x'.repeat(141) },
    ]) {
      await request(app.getHttpServer())
        .post(base + '/borradores')
        .set('x-cuenta-prueba', 'editor')
        .send(datos)
        .expect(400);
    }
    for (const query of ['pagina=0', 'limite=101', 'extra=1']) {
      await request(app.getHttpServer())
        .get(base + '/borradores?' + query)
        .set('x-cuenta-prueba', 'editor')
        .expect(400);
    }
    await request(app.getHttpServer())
      .get(base + '/incorrecto')
      .set('x-cuenta-prueba', 'editor')
      .expect(400);
  });

  it('ejecuta las 46 solicitudes y sus scripts de la colección de Postman', async () => {
    type Solicitud = {
      name: string;
      request: {
        method: string;
        url: string;
        header: { key: string; value: string }[];
        body?: { raw: string };
      };
      event: { listen: string; script: { exec: string[] } }[];
    };
    const coleccion = JSON.parse(
      readFileSync(
        join(__dirname, 'borradores.postman_collection.json'),
        'utf8',
      ),
    ) as {
      variable: { key: string; value: string }[];
      item: { name: string; item: Solicitud[] }[];
    };
    const variables = new Map(coleccion.variable.map((v) => [v.key, v.value]));
    for (const clave of [
      'cookie_editor',
      'cookie_supervisor',
      'cookie_superadmin',
      'cookie_otro_editor',
    ]) {
      expect(variables.get(clave)).toBe('');
    }
    variables.set('cookie_editor', 'editor');
    variables.set('cookie_supervisor', 'supervisor');
    variables.set('cookie_superadmin', 'superadmin');
    variables.set('cookie_otro_editor', 'otro');
    variables.set('id_firma_editorial', firmas[0]);
    const reemplazar = (texto: string) =>
      texto.replace(/{{(.*?)}}/g, (_total: string, clave: string) => {
        const valor = variables.get(clave);
        if (!valor) throw new Error('Variable sin configurar: ' + clave);
        return valor;
      });
    let ejecutadas = 0;
    for (const carpeta of coleccion.item) {
      for (const solicitud of carpeta.item) {
        const pm = {
          collectionVariables: {
            get: (clave: string) => variables.get(clave),
            set: (clave: string, valor: string) => variables.set(clave, valor),
          },
        };
        for (const evento of solicitud.event.filter(
          (e) => e.listen === 'prerequest',
        )) {
          runInNewContext(evento.script.exec.join('\n'), { pm });
        }
        const url = new URL(reemplazar(solicitud.request.url));
        const metodo = solicitud.request.method.toLowerCase() as
          'get' | 'post' | 'patch';
        const peticion = request(app.getHttpServer())[metodo](
          url.pathname + url.search,
        );
        const cookie = solicitud.request.header.find((h) => h.key === 'Cookie');
        // El servidor de pruebas usa identidades simuladas y persistencia real.
        if (cookie) peticion.set('x-cuenta-prueba', reemplazar(cookie.value));
        if (solicitud.request.body) {
          peticion.send(
            JSON.parse(reemplazar(solicitud.request.body.raw)) as Record<
              string,
              unknown
            >,
          );
        } else {
          expect(metodo).toBe('get');
        }
        const respuesta = await peticion;
        const contexto = {
          pm: {
            ...pm,
            response: {
              code: respuesta.status,
              json: (): unknown => respuesta.body,
              to: {
                have: {
                  status: (codigo: number) =>
                    expect(respuesta.status).toBe(codigo),
                },
              },
            },
            test: (nombre: string, comprobar: () => void) => {
              try {
                comprobar();
              } catch (error) {
                throw new Error(
                  carpeta.name + ' / ' + solicitud.name + ' / ' + nombre,
                  { cause: error },
                );
              }
            },
          },
        };
        for (const evento of solicitud.event.filter(
          (e) => e.listen === 'test',
        )) {
          runInNewContext(evento.script.exec.join('\n'), contexto);
        }
        ejecutadas++;
      }
    }
    expect(ejecutadas).toBe(46);
  }, 20000);
});
