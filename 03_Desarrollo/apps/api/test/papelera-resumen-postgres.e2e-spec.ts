import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { NoticiasModule } from '../src/noticias/noticias.module';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';

const conPostgres =
  process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;
conPostgres('Resumen global y Papelera del Editor', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const editores = [randomUUID(), randomUUID()];
  const base = '/api/noticias';
  const recursosPrueba: string[] = [];
  const firmasPrueba: string[] = [];
  const etiquetasPrueba: string[] = [];
  const crear = (
    estado = 'borrador',
    publicacion = 'sin_publicar',
    editor = 0,
  ) =>
    prisma.noticia.create({
      data: {
        id_usuario_editor: editores[editor],
        slug: randomUUID(),
        estado_publicacion: publicacion,
        versiones: {
          create: {
            numero: 1,
            titulo: 'Tema de prueba',
            estado_trabajo: estado,
            cuerpo_html: '<p>Contenido conservado</p>',
          },
        },
      },
      include: { versiones: true },
    });
  const limpiar = async () => {
    const noticia = { id_usuario_editor: { in: editores } };
    await prisma.notificacion.deleteMany({ where: { noticia } });
    await prisma.solicitudEditorial.deleteMany({ where: { noticia } });
    await prisma.eventoHistorial.deleteMany({
      where: { OR: [{ noticia }, { id_usuario_actor: { in: editores } }] },
    });
    await prisma.noticia.updateMany({
      where: noticia,
      data: { id_version_publica: null },
    });
    await prisma.versionAutor.deleteMany({ where: { version: { noticia } } });
    await prisma.versionEtiqueta.deleteMany({
      where: { version: { noticia } },
    });
    await prisma.usoRecursoVersion.deleteMany({
      where: { version: { noticia } },
    });
    await prisma.versionNoticia.deleteMany({ where: { noticia } });
    await prisma.noticia.deleteMany({ where: noticia });
    await prisma.firmaEditorial.deleteMany({
      where: { id_firma_editorial: { in: firmasPrueba } },
    });
    await prisma.etiqueta.deleteMany({
      where: { id_etiqueta: { in: etiquetasPrueba } },
    });
    await prisma.recursoMultimedia.deleteMany({
      where: { id_recurso_multimedia: { in: recursosPrueba } },
    });
    recursosPrueba.length = firmasPrueba.length = etiquetasPrueba.length = 0;
  };
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [NoticiasModule] })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (_i: string, _s: string, token: string) => ({
          id_usuario: editores[token === 'otro' ? 1 : 0],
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
        nombre_usuario: 'Prueba Papelera',
        activo: true,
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
  beforeEach(limpiar);
  afterAll(async () => {
    try {
      await limpiar();
      await prisma.usuario.deleteMany({
        where: { id_usuario: { in: editores } },
      });
    } finally {
      await app.close();
    }
  });
  const get = (ruta: string, cuenta = 'editor') =>
    request(app.getHttpServer())
      .get(base + ruta)
      .set('x-cuenta-prueba', cuenta);
  const retirar = (
    n: { id_noticia: string; versiones: { id_version_noticia: string }[] },
    cuenta = 'editor',
  ) =>
    request(app.getHttpServer())
      .post(base + '/' + n.id_noticia + '/papelera')
      .set('x-cuenta-prueba', cuenta)
      .send({
        id_version_noticia: n.versiones[0].id_version_noticia,
        titulo_confirmacion: 'Tema de prueba',
      });

  it('cuenta todos los temas y solo la última versión, sin depender de filtros, página o propietario ajeno', async () => {
    for (let i = 0; i < 6; i++) await crear();
    await crear('devuelta');
    await crear('cerrada', 'publicada');
    await crear('pendiente_aprobacion');
    await crear('borrador', 'sin_publicar', 1);
    const cambio = await crear();
    await prisma.versionNoticia.create({
      data: {
        id_noticia: cambio.id_noticia,
        numero: 2,
        titulo: 'Versión cerrada',
        estado_trabajo: 'cerrada',
      },
    });
    const a = await get('/mis-temas?limite=2').expect(200);
    const b = await get(
      '/mis-temas?estado_trabajo=borrador&limite=2&pagina=2',
    ).expect(200);
    expect(a.body.resumen).toEqual({
      total: 10,
      borradores: 6,
      en_revision: 1,
      por_corregir: 1,
      publicadas: 1,
    });
    expect(b.body.resumen).toEqual(a.body.resumen);
    expect(b.body.total).toBe(6);
    expect(b.body.elementos).toHaveLength(2);
  });
  it('limita diez borradores en Papelera por Editor, pero no los cerrados ni otros editores', async () => {
    for (let i = 0; i < 9; i++) {
      const n = await crear();
      await retirar(n).expect(200);
    }
    const decimo = await crear('devuelta');
    await retirar(decimo).expect(200);
    await retirar(decimo).expect(200);
    const extra = await crear();
    await retirar(extra).expect(409);
    const cerrado = await crear('cerrada');
    await retirar(cerrado).expect(200);
    const otro = await crear('borrador', 'sin_publicar', 1);
    await retirar(otro, 'otro').expect(200);
    const respuestas = await get('/papelera').expect(200);
    expect(respuestas.body.total).toBe(11);
  });
  it('serializa envíos concurrentes para no superar el cupo de Papelera', async () => {
    for (let i = 0; i < 9; i++) {
      const n = await crear();
      await retirar(n).expect(200);
    }
    const uno = await crear(),
      dos = await crear();
    const resultados = await Promise.all([retirar(uno), retirar(dos)]);
    expect(resultados.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await get('/papelera').expect(200)).body.total).toBe(10);
  });
  it('retira, conserva contenido e historial y no duplica el evento al repetir o concurrir', async () => {
    const n = await crear();
    const resultados = await Promise.all([retirar(n), retirar(n)]);
    expect(resultados.map((r) => r.status)).toEqual([200, 200]);
    expect((await get('/mis-temas').expect(200)).body).toMatchObject({
      total: 0,
      resumen: { borradores: 0 },
    });
    expect((await get('/papelera').expect(200)).body.total).toBe(1);
    expect(
      (await get('/papelera/' + n.id_noticia).expect(200)).body.versiones[0]
        .cuerpo_html,
    ).toBe('<p>Contenido conservado</p>');
    await get('/' + n.id_noticia).expect(404);
    const historial = await get(
      '/papelera/' + n.id_noticia + '/historial',
    ).expect(200);
    expect(
      historial.body.elementos.filter(
        (e: { accion: string }) => e.accion === 'noticia_enviada_papelera',
      ),
    ).toHaveLength(1);
    await request(app.getHttpServer())
      .patch(base + '/' + n.id_noticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send({ titulo: 'No modificar' })
      .expect(404);
  });
  it.each([
    ['cerrada', 'publicada'],
    ['cerrada', 'programada'],
    ['pendiente_aprobacion', 'sin_publicar'],
  ])('impide retirar %s / %s', async (estado, publicacion) => {
    const n = await crear(estado, publicacion);
    await retirar(n).expect(409);
    expect((await get('/papelera').expect(200)).body.total).toBe(0);
  });
  it('rechaza versión obsoleta y conserva la noticia', async () => {
    const n = await crear();
    await prisma.versionNoticia.create({
      data: { id_noticia: n.id_noticia, numero: 2, titulo: 'Nuevo borrador' },
    });
    await retirar(n).expect(409);
    await get('/' + n.id_noticia).expect(200);
  });
  it('aísla los propietarios en lectura, historial y escritura', async () => {
    const n = await crear();
    await retirar(n, 'otro').expect(404);
    await retirar(n).expect(200);
    expect((await get('/papelera', 'otro').expect(200)).body.total).toBe(0);
    await get('/papelera/' + n.id_noticia, 'otro').expect(404);
    await get('/papelera/' + n.id_noticia + '/historial', 'otro').expect(404);
  });
  it.each(['supervisor', 'superadmin'])(
    'impide enviar y consultar Papelera al rol %s',
    async (cuenta) => {
      const n = await crear();
      await retirar(n, cuenta).expect(403);
      await get('/papelera', cuenta).expect(403);
    },
  );
  it('exige sesión y UUID válidos', async () => {
    await request(app.getHttpServer())
      .get(base + '/papelera')
      .expect(401);
    await get('/papelera/no-uuid').expect(400);
  });
  it('cancela las solicitudes pendientes al retirar, conservando el motivo y el registro', async () => {
    const n = await crear('cerrada', 'despublicada');
    const solicitud = await prisma.solicitudEditorial.create({
      data: {
        id_noticia: n.id_noticia,
        id_usuario_solicitante: editores[0],
        tipo: 'republicacion',
        motivo: 'Ejemplo',
      },
    });
    await retirar(n).expect(200);
    const r = await prisma.solicitudEditorial.findUniqueOrThrow({
      where: { id_solicitud_editorial: solicitud.id_solicitud_editorial },
    });
    expect(r.estado).toBe('cancelada');
    expect(r.cerrada_en).not.toBeNull();
    expect(r.motivo).toBe('Ejemplo');
  });
  const confirmar = (
    n: { id_noticia: string; versiones: { id_version_noticia: string }[] },
    titulo = 'Tema de prueba',
    cuenta = 'editor',
    eliminar = false,
  ) => {
    const r = eliminar
      ? request(app.getHttpServer()).delete(base + '/papelera/' + n.id_noticia)
      : request(app.getHttpServer()).post(
          base + '/' + n.id_noticia + '/restaurar',
        );
    return r.set('x-cuenta-prueba', cuenta).send({
      id_version_noticia: n.versiones[0].id_version_noticia,
      titulo_confirmacion: titulo,
    });
  };
  it('exige el título correcto en el servidor para retirar, restaurar y eliminar', async () => {
    const n = await crear();
    await request(app.getHttpServer())
      .post(base + '/' + n.id_noticia + '/papelera')
      .set('x-cuenta-prueba', 'editor')
      .send({ id_version_noticia: n.versiones[0].id_version_noticia })
      .expect(400);
    await request(app.getHttpServer())
      .post(base + '/' + n.id_noticia + '/papelera')
      .set('x-cuenta-prueba', 'editor')
      .send({
        id_version_noticia: n.versiones[0].id_version_noticia,
        titulo_confirmacion: 'Otro título',
      })
      .expect(400);
    await retirar(n).expect(200);
    await confirmar(n, 'Otro título').expect(400);
    await confirmar(n, 'Otro título', 'editor', true).expect(400);
    await get('/papelera/' + n.id_noticia).expect(200);
  });
  it('restaura un borrador sin perder contenido ni duplicar la versión y retira el tema de Papelera', async () => {
    const n = await crear();
    await retirar(n).expect(200);
    await confirmar(n).expect(200);
    await confirmar(n).expect(409);
    await get('/papelera/' + n.id_noticia).expect(404);
    const detalle = await get('/' + n.id_noticia).expect(200);
    expect(detalle.body).toMatchObject({
      estado_publicacion: 'sin_publicar',
      enviada_papelera_en: null,
      versiones: [
        {
          estado_trabajo: 'borrador',
          cuerpo_html: '<p>Contenido conservado</p>',
        },
      ],
    });
    expect(
      await prisma.versionNoticia.count({
        where: { id_noticia: n.id_noticia },
      }),
    ).toBe(1);
    expect(
      await prisma.eventoHistorial.count({
        where: { id_noticia: n.id_noticia, accion: 'noticia_restaurada' },
      }),
    ).toBe(1);
  });
  it('respeta el máximo de cinco borradores al restaurar', async () => {
    const n = await crear();
    await retirar(n).expect(200);
    for (let i = 0; i < 5; i++) await crear();
    await confirmar(n).expect(409);
    await get('/papelera/' + n.id_noticia).expect(200);
  });
  it('una versión cerrada vuelve como nuevo borrador, manteniendo la anterior sin publicar', async () => {
    const n = await crear('cerrada', 'despublicada');
    await retirar(n).expect(200);
    await confirmar(n).expect(200);
    const versiones = await prisma.versionNoticia.findMany({
      where: { id_noticia: n.id_noticia },
      orderBy: { numero: 'asc' },
    });
    expect(versiones.map((v) => v.estado_trabajo)).toEqual([
      'cerrada',
      'borrador',
    ]);
    expect(versiones[1].cuerpo_html).toBe(versiones[0].cuerpo_html);
    expect(
      (await get('/' + n.id_noticia).expect(200)).body.estado_publicacion,
    ).toBe('despublicada');
    expect(
      await prisma.programacionPublicacion.count({
        where: { id_noticia: n.id_noticia },
      }),
    ).toBe(0);
  });
  it('rechaza restaurar o eliminar un tema que no está en Papelera', async () => {
    const n = await crear();
    await confirmar(n).expect(409);
    await confirmar(n, 'Tema de prueba', 'editor', true).expect(409);
  });
  it('elimina solo el borrador nunca enviado y conserva la auditoría sin relaciones rotas', async () => {
    const n = await crear();
    await retirar(n).expect(200);
    const lista = await get('/papelera').expect(200);
    expect(lista.body.elementos[0].puede_eliminar_definitivamente).toBe(true);
    await confirmar(n, 'Tema de prueba', 'editor', true).expect(200);
    expect(
      await prisma.noticia.findUnique({ where: { id_noticia: n.id_noticia } }),
    ).toBeNull();
    expect(
      await prisma.versionNoticia.count({
        where: { id_noticia: n.id_noticia },
      }),
    ).toBe(0);
    const eventos = await prisma.eventoHistorial.findMany({
      where: { id_elemento: n.id_noticia },
    });
    expect(
      eventos.some((e) => e.accion === 'noticia_eliminada_definitivamente'),
    ).toBe(true);
    expect(
      eventos.every(
        (e) => e.id_noticia === null && e.id_version_noticia === null,
      ),
    ).toBe(true);
    await confirmar(n, 'Tema de prueba', 'editor', true).expect(404);
  });
  it('elimina el contenido editorial y conserva solo la auditoría mínima', async () => {
    const n = await crear();
    await prisma.eventoHistorial.create({
      data: {
        id_usuario_actor: editores[0],
        id_noticia: n.id_noticia,
        id_version_noticia: n.versiones[0].id_version_noticia,
        accion: 'borrador_enviado',
        origen: 'usuario',
      },
    });
    await retirar(n).expect(200);
    expect(
      (await get('/papelera').expect(200)).body.elementos[0]
        .puede_eliminar_definitivamente,
    ).toBe(true);
    await confirmar(n, 'Tema de prueba', 'editor', true).expect(200);
    await get('/papelera/' + n.id_noticia).expect(404);
  });
  it('restaurar y eliminar exigen propiedad y rol Editor', async () => {
    const n = await crear();
    await retirar(n).expect(200);
    for (const cuenta of ['supervisor', 'superadmin', 'otro']) {
      const codigo = cuenta === 'otro' ? 404 : 403;
      await confirmar(n, 'Tema de prueba', cuenta).expect(codigo);
      await confirmar(n, 'Tema de prueba', cuenta, true).expect(codigo);
    }
  });
  it('serializa dos restauraciones para no crear dos borradores', async () => {
    const n = await crear('cerrada');
    await retirar(n).expect(200);
    const resultados = await Promise.all([confirmar(n), confirmar(n)]);
    expect(resultados.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await prisma.versionNoticia.count({
        where: { id_noticia: n.id_noticia },
      }),
    ).toBe(2);
  });
  const recursoPrueba = async () => {
    const r = await prisma.recursoMultimedia.create({
      data: {
        id_usuario_registrador: editores[0],
        tipo: 'imagen',
        proveedor: 'prueba',
        espacio_proveedor: 'papelera',
        identificador_externo: randomUUID(),
      },
    });
    recursosPrueba.push(r.id_recurso_multimedia);
    return r;
  };
  it('restaurar una versión cerrada conserva firmas, etiquetas e imágenes reutilizando los recursos', async () => {
    const n = await crear('cerrada');
    const r = await recursoPrueba();
    const firma = await prisma.firmaEditorial.create({
      data: { nombre_publico_firma: 'Firma conservada' },
    });
    firmasPrueba.push(firma.id_firma_editorial);
    const etiqueta = await prisma.etiqueta.create({
      data: {
        nombre_etiqueta: 'Etiqueta conservada',
        nombre_normalizado_etiqueta: randomUUID(),
      },
    });
    etiquetasPrueba.push(etiqueta.id_etiqueta);
    const id_version_noticia = n.versiones[0].id_version_noticia;
    await prisma.versionAutor.create({
      data: {
        id_version_noticia,
        id_firma_editorial: firma.id_firma_editorial,
        posicion: 1,
        nombre_publico_autor: 'Firma histórica',
      },
    });
    await prisma.versionEtiqueta.create({
      data: { id_version_noticia, id_etiqueta: etiqueta.id_etiqueta },
    });
    await prisma.usoRecursoVersion.create({
      data: {
        id_version_noticia,
        id_recurso_multimedia: r.id_recurso_multimedia,
        funcion: 'portada',
        texto_alternativo: 'Imagen histórica',
        credito: 'Crédito conservado',
      },
    });
    await retirar(n).expect(200);
    await confirmar(n).expect(200);
    const detalle = (await get('/' + n.id_noticia).expect(200)).body
      .versiones[0];
    expect(detalle.autores[0].nombre_publico_autor).toBe('Firma histórica');
    expect(detalle.etiquetas[0].id_etiqueta).toBe(etiqueta.id_etiqueta);
    expect(detalle.usos_multimedia[0]).toMatchObject({
      id_recurso_multimedia: r.id_recurso_multimedia,
      texto_alternativo: 'Imagen histórica',
      credito: 'Crédito conservado',
    });
    expect(
      await prisma.usoRecursoVersion.count({
        where: { id_recurso_multimedia: r.id_recurso_multimedia },
      }),
    ).toBe(2);
  });
  it('eliminar un borrador no borra sus recursos de la biblioteca', async () => {
    const n = await crear();
    const r = await recursoPrueba();
    await prisma.usoRecursoVersion.create({
      data: {
        id_version_noticia: n.versiones[0].id_version_noticia,
        id_recurso_multimedia: r.id_recurso_multimedia,
        funcion: 'contenido',
      },
    });
    await retirar(n).expect(200);
    await confirmar(n, 'Tema de prueba', 'editor', true).expect(200);
    expect(
      await prisma.recursoMultimedia.findUnique({
        where: { id_recurso_multimedia: r.id_recurso_multimedia },
      }),
    ).not.toBeNull();
    expect(
      await prisma.usoRecursoVersion.count({
        where: { id_recurso_multimedia: r.id_recurso_multimedia },
      }),
    ).toBe(0);
  });
});
