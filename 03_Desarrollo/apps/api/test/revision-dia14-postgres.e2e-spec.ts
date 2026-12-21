import { BadGatewayException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { NoticiasModule } from '../src/noticias/noticias.module';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { Prisma } from '../src/generado/prisma/client';
import { YoutubeService } from '../src/noticias/youtube.service';
import { normalizarYoutube } from '../src/noticias/youtube';
import { configurarApi } from '../src/configurar-api';

const conPostgres =
  process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;
type Tema = {
  id_noticia: string;
  id_version_publica: string | null;
  estado_publicacion: string;
  versiones: {
    id_version_noticia: string;
    titulo: string;
    estado_trabajo: string;
    enviada_en: string | null;
    modalidad_propuesta: string | null;
    publicacion_propuesta_en: string | null;
  }[];
};
const leerRespuesta = (r: { body: unknown }) =>
  r.body as Tema & {
    total: number;
    errores: { codigo: string }[];
    elementos: { accion: string }[];
  };
conPostgres('Día 14: envío, reenvío e historial con PostgreSQL', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const usuarios = [randomUUID(), randomUUID()];
  const responsable = randomUUID();
  const seccion = randomUUID();
  const categoria = randomUUID();
  const firma = randomUUID();
  const recursos = [randomUUID(), randomUUID()];
  const verificar = jest.fn((url: string) =>
    Promise.resolve({
      ...normalizarYoutube(url),
      autor: 'Canal de prueba',
      verificado_en: new Date().toISOString(),
    }),
  );
  const api = () => request(app.getHttpServer());
  const futuro = (minutos = 60) =>
    new Date(Date.now() + minutos * 60000).toISOString();
  const patch = (n: Tema, datos: object, token = 'editor') =>
    api()
      .patch(`/api/noticias/${n.id_noticia}/borrador`)
      .set('x-cuenta-prueba', token)
      .send(datos);
  const enviar = (
    n: Tema,
    token = 'editor',
    id = n.versiones[0].id_version_noticia,
  ) =>
    api()
      .post(`/api/noticias/${n.id_noticia}/enviar-revision`)
      .set('x-cuenta-prueba', token)
      .send({ id_version_noticia: id });
  const portada = (indice = 0, funcion = 'portada', orden?: number) => ({
    id_recurso_multimedia: recursos[indice],
    funcion,
    orden,
    texto_alternativo: 'Artesanos en una feria',
    credito: 'Autor de prueba',
  });
  const asociar = (n: Tema, imagenes = [portada()]) =>
    api()
      .put(
        `/api/noticias/${n.id_noticia}/versiones/${n.versiones[0].id_version_noticia}/imagenes`,
      )
      .set('x-cuenta-prueba', 'editor')
      .send({ imagenes });
  async function crear(formato = 'nota', completo = true): Promise<Tema> {
    const r = await api()
      .post('/api/noticias/borradores')
      .set('x-cuenta-prueba', 'editor')
      .send({ titulo: 'Noticia para revisión', formato })
      .expect(201);
    const n = leerRespuesta(r) as Tema;
    if (completo)
      await patch(n, {
        resumen_breve: 'Resumen para el lector.',
        id_seccion: seccion,
        id_categoria: categoria,
        id_firmas_autoras: [firma],
        cuerpo_html: '<p>Contenido editorial de prueba.</p>',
        modalidad_propuesta: 'inmediata',
      }).expect(200);
    return n;
  }
  const limpiar = async () => {
    const propias = { id_usuario_editor: { in: usuarios } };
    await prisma.noticia.updateMany({
      where: propias,
      data: { id_version_publica: null },
    });
    await prisma.eventoHistorial.deleteMany({ where: { noticia: propias } });
    await prisma.revisionEditorial.deleteMany({
      where: { version: { noticia: propias } },
    });
    await prisma.usoRecursoVersion.deleteMany({
      where: { version: { noticia: propias } },
    });
    await prisma.versionAutor.deleteMany({
      where: { version: { noticia: propias } },
    });
    await prisma.versionEtiqueta.deleteMany({
      where: { version: { noticia: propias } },
    });
    await prisma.versionNoticia.deleteMany({ where: { noticia: propias } });
    await prisma.noticia.deleteMany({ where: propias });
    await prisma.recursoMultimedia.deleteMany({
      where: { id_usuario_registrador: { in: usuarios }, tipo: 'video' },
    });
  };
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [NoticiasModule] })
      .overrideProvider(YoutubeService)
      .useValue({ verificar })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (_iss: string, _sub: string, token: string) => ({
          id_usuario: token === 'otro' ? usuarios[1] : usuarios[0],
          nombre: 'Editor de prueba',
          rol: token === 'otro' ? 'editor' : token,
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
        nombre_usuario: 'Prueba día 14',
        activo: true,
      })),
    });
    await prisma.seccion.create({
      data: {
        id_seccion: seccion,
        nombre_seccion: 'Sección día 14 ' + seccion,
        orden: 999,
      },
    });
    await prisma.categoria.create({
      data: {
        id_categoria: categoria,
        id_seccion: seccion,
        nombre_categoria: 'Categoría día 14',
        orden: 999,
      },
    });
    await prisma.firmaEditorial.create({
      data: {
        id_firma_editorial: firma,
        nombre_publico_firma: 'Firma de prueba',
      },
    });
    await prisma.recursoMultimedia.createMany({
      data: recursos.map((id_recurso_multimedia) => ({
        id_recurso_multimedia,
        id_usuario_registrador: usuarios[0],
        tipo: 'imagen',
        proveedor: 'cloudinary',
        espacio_proveedor: 'prueba-dia14',
        identificador_externo: id_recurso_multimedia,
        ubicacion: `https://res.cloudinary.com/prueba-dia14/image/upload/${id_recurso_multimedia}.jpg`,
        formato: 'jpeg',
        ancho_px: 1280,
        alto_px: 720,
        tamano_bytes: 20000,
        credito_origen: 'Autor',
      })),
    });
    await prisma.usuario.create({
      data: {
        id_usuario: responsable,
        id_rol: (
          await prisma.rol.findUniqueOrThrow({
            where: { codigo: 'supervisor' },
          })
        ).id_rol,
        nombre_usuario: 'Supervisor prueba día 14',
        activo: true,
      },
    });
    await prisma.usuario.updateMany({
      where: { id_usuario: { in: usuarios } },
      data: { id_supervisor: responsable },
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
    jest.restoreAllMocks();
    verificar.mockClear();
    await limpiar();
    await prisma.usuario.updateMany({
      where: { id_usuario: { in: usuarios } },
      data: { activo: true },
    });
    await prisma.categoria.update({
      where: { id_categoria: categoria },
      data: { activo: true },
    });
  });
  afterAll(async () => {
    try {
      await limpiar();
      await prisma.recursoMultimedia.deleteMany({
        where: { id_recurso_multimedia: { in: recursos } },
      });
      await prisma.firmaEditorial.delete({
        where: { id_firma_editorial: firma },
      });
      await prisma.categoria.delete({ where: { id_categoria: categoria } });
      await prisma.seccion.delete({ where: { id_seccion: seccion } });
      await prisma.usuario.deleteMany({
        where: { id_usuario: { in: usuarios } },
      });
    } finally {
      await app.close();
    }
  });

  it.each(['nota', 'columna'])(
    'envía %s, deja copia del contenido, bloquea cambios y no publica',
    async (formato) => {
      const n = await crear(formato);
      const r = await enviar(n).expect(200);
      const v = (leerRespuesta(r) as Tema).versiones[0];
      expect(v.estado_trabajo).toBe('pendiente_aprobacion');
      expect(v.enviada_en).not.toBeNull();
      expect(leerRespuesta(r).estado_publicacion).toBe('sin_publicar');
      expect(leerRespuesta(r).id_version_publica).toBeNull();
      await patch(n, { titulo: 'Cambio no permitido' }).expect(409);
      await asociar(n).expect(409);
      await enviar(n).expect(409);
      const evento = await prisma.eventoHistorial.findFirstOrThrow({
        where: { id_noticia: n.id_noticia, accion: 'borrador_enviado' },
      });
      expect(evento.id_usuario_actor).toBe(usuarios[0]);
      expect(evento.detalle).toMatchObject({
        estado_anterior: 'borrador',
        estado_nuevo: 'pendiente_aprobacion',
        version_enviada: {
          titulo: 'Noticia para revisión',
          autores: [{ nombre_publico_autor: 'Firma de prueba' }],
          estado_trabajo: 'pendiente_aprobacion',
        },
      });
      const listado = await api()
        .get(
          '/api/noticias/mis-temas?estado_trabajo=pendiente_aprobacion&buscar=REVISI%C3%93N&limite=1',
        )
        .set('x-cuenta-prueba', 'editor')
        .expect(200);
      expect(leerRespuesta(listado).total).toBe(1);
      const borradores = await api()
        .get('/api/noticias/borradores')
        .set('x-cuenta-prueba', 'editor')
        .expect(200);
      expect(leerRespuesta(borradores).total).toBe(0);
      const historia = await api()
        .get(`/api/noticias/${n.id_noticia}/historial?limite=1&pagina=3`)
        .set('x-cuenta-prueba', 'editor')
        .expect(200);
      expect(leerRespuesta(historia).total).toBe(3);
      expect(leerRespuesta(historia).elementos[0].accion).toBe(
        'borrador_enviado',
      );
    },
  );
  it('guarda programación con zona, destacado y retiro, sin crear una programación autorizada', async () => {
    const n = await crear();
    const publicacion = futuro(60);
    const retiro = futuro(120);
    const r = await patch(n, {
      modalidad_propuesta: 'programada',
      publicacion_propuesta_en: publicacion,
      retiro_propuesto_en: retiro,
      destacado_propuesto: true,
      mostrar_portada_en_tarjeta: false,
    }).expect(200);
    expect(leerRespuesta(r).versiones[0]).toMatchObject({
      modalidad_propuesta: 'programada',
      publicacion_propuesta_en: publicacion,
      retiro_propuesto_en: retiro,
      destacado_propuesto: true,
      mostrar_portada_en_tarjeta: false,
    });
    await enviar(n).expect(200);
    expect(
      await prisma.programacionPublicacion.count({
        where: { id_noticia: n.id_noticia },
      }),
    ).toBe(0);
  });
  it('permite retiro opcional futuro en publicación al aprobar y vaciar propuestas al guardar', async () => {
    const n = await crear();
    await patch(n, {
      modalidad_propuesta: 'programada',
      publicacion_propuesta_en: futuro(),
      retiro_propuesto_en: futuro(120),
    }).expect(200);
    const r = await patch(n, {
      modalidad_propuesta: 'inmediata',
      publicacion_propuesta_en: null,
      retiro_propuesto_en: futuro(120),
    }).expect(200);
    expect(leerRespuesta(r).versiones[0].publicacion_propuesta_en).toBeNull();
    await enviar(n).expect(200);
  });
  it('mantiene el borrador incompleto y explica cada mínimo antes de enviar', async () => {
    const n = await crear('nota', false);
    const r = await enviar(n).expect(400);
    expect(
      leerRespuesta(r).errores.map((e: { codigo: string }) => e.codigo),
    ).toEqual(
      expect.arrayContaining([
        'RESUMEN_REQUERIDO',
        'CLASIFICACION_REQUERIDA',
        'AUTORIA_REQUERIDA',
        'CUERPO_REQUERIDO',
        'MODALIDAD_REQUERIDA',
      ]),
    );
    const v = await prisma.versionNoticia.findUniqueOrThrow({
      where: { id_version_noticia: n.versiones[0].id_version_noticia },
    });
    expect(v.estado_trabajo).toBe('borrador');
    expect(v.enviada_en).toBeNull();
    expect(
      await prisma.eventoHistorial.count({
        where: { id_noticia: n.id_noticia, accion: 'borrador_enviado' },
      }),
    ).toBe(0);
  });
  it.each([
    { modalidad_propuesta: 'programada' },
    {
      modalidad_propuesta: 'programada',
      publicacion_propuesta_en: '2020-01-01T00:00:00Z',
    },
    {
      modalidad_propuesta: 'inmediata',
      publicacion_propuesta_en: '2099-01-01T00:00:00Z',
    },
    {
      modalidad_propuesta: 'inmediata',
      retiro_propuesto_en: '2020-01-01T00:00:00Z',
    },
    {
      modalidad_propuesta: 'programada',
      publicacion_propuesta_en: '2099-01-02T00:00:00Z',
      retiro_propuesto_en: '2099-01-01T00:00:00Z',
    },
  ])('rechaza una propuesta inconsistente al enviar: %j', async (datos) => {
    const n = await crear();
    await patch(n, datos).expect(200);
    await enviar(n).expect(400);
  });
  it.each([
    { modalidad_propuesta: 'ahora' },
    { publicacion_propuesta_en: '2099-02-30T10:00:00-05:00' },
    { publicacion_propuesta_en: '2099-01-01T10:00:00' },
    { retiro_propuesto_en: '' },
    { destacado_propuesto: 'true' },
    { estado_trabajo: 'pendiente_aprobacion' },
    { orden_destacado: 1 },
  ])(
    'rechaza datos inválidos o campos que el Editor no puede confirmar: %j',
    async (datos) => {
      const n = await crear();
      await patch(n, datos).expect(400);
    },
  );
  it('normaliza fechas con offset a UTC', async () => {
    const n = await crear();
    const r = await patch(n, {
      modalidad_propuesta: 'programada',
      publicacion_propuesta_en: '2099-01-01T10:00:00-05:00',
    }).expect(200);
    expect(leerRespuesta(r).versiones[0].publicacion_propuesta_en).toBe(
      '2099-01-01T15:00:00.000Z',
    );
  });
  it.each(['supervisor', 'superadmin', 'otro'])(
    'rechaza envío e historial para %s',
    async (token) => {
      const n = await crear();
      await enviar(n, token).expect(token === 'otro' ? 404 : 403);
      await api()
        .get(`/api/noticias/${n.id_noticia}/historial`)
        .set('x-cuenta-prueba', token)
        .expect(token === 'otro' ? 404 : 403);
    },
  );
  it('exige sesión, versión actual y propiedad fuera de Papelera', async () => {
    const n = await crear();
    await api()
      .post(`/api/noticias/${n.id_noticia}/enviar-revision`)
      .send({ id_version_noticia: n.versiones[0].id_version_noticia })
      .expect(401);
    await enviar(n, 'editor', randomUUID()).expect(409);
    await api()
      .post(`/api/noticias/${n.id_noticia}/enviar-revision`)
      .set('x-cuenta-prueba', 'editor')
      .send({})
      .expect(400);
    await prisma.noticia.update({
      where: { id_noticia: n.id_noticia },
      data: { enviada_papelera_en: new Date() },
    });
    await enviar(n).expect(404);
    await api()
      .get(`/api/noticias/${n.id_noticia}/historial`)
      .set('x-cuenta-prueba', 'editor')
      .expect(404);
  });
  it('serializa dos envíos simultáneos y registra una sola transición', async () => {
    const n = await crear();
    const r = await Promise.all([enviar(n), enviar(n)]);
    expect(r.map((v) => v.status).sort()).toEqual([200, 409]);
    expect(
      await prisma.eventoHistorial.count({
        where: { id_noticia: n.id_noticia, accion: 'borrador_enviado' },
      }),
    ).toBe(1);
  });
  it.each(['pendiente_aprobacion', 'cerrada'])(
    'no acepta enviar desde el estado %s',
    async (estado) => {
      const n = await crear();
      await prisma.versionNoticia.update({
        where: { id_version_noticia: n.versiones[0].id_version_noticia },
        data: { estado_trabajo: estado },
      });
      await enviar(n).expect(409);
    },
  );
  it('reenvía una versión devuelta conservando la copia del primer envío', async () => {
    const n = await crear();
    await enviar(n).expect(200);
    // La devolución se prepara como fixture: la acción del Supervisor pertenece al día 15.
    await prisma.versionNoticia.update({
      where: { id_version_noticia: n.versiones[0].id_version_noticia },
      data: { estado_trabajo: 'devuelta' },
    });
    await patch(n, { titulo: 'Título corregido' }).expect(200);
    await enviar(n).expect(200);
    const eventos = await prisma.eventoHistorial.findMany({
      where: {
        id_noticia: n.id_noticia,
        accion: { in: ['borrador_enviado', 'borrador_reenviado'] },
      },
      orderBy: { ocurrido_en: 'asc' },
    });
    expect(eventos.map((e) => e.accion)).toEqual([
      'borrador_enviado',
      'borrador_reenviado',
    ]);
    expect(eventos[0].detalle).toMatchObject({
      version_enviada: { titulo: 'Noticia para revisión' },
    });
    expect(eventos[1].detalle).toMatchObject({
      estado_anterior: 'devuelta',
      version_enviada: { titulo: 'Título corregido' },
    });
  });
  it('valida portada, dos imágenes y créditos al enviar una galería', async () => {
    const n = await crear('galeria');
    await enviar(n).expect(400);
    await asociar(n, [
      portada(0, 'galeria', 1),
      portada(1, 'galeria', 2),
      portada(0),
    ]).expect(200);
    await enviar(n).expect(200);
  });
  it('comprueba YouTube al enviar y no cambia el estado si el proveedor falla', async () => {
    const n = await crear('video');
    await patch(n, {
      video_youtube_url: 'https://youtu.be/M7lc1UVf-VE',
    }).expect(200);
    await asociar(n).expect(200);
    verificar.mockRejectedValueOnce(
      new BadGatewayException('Proveedor no disponible'),
    );
    const r = await enviar(n).expect(400);
    expect(leerRespuesta(r).errores).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ codigo: 'VIDEO_NO_VERIFICABLE' }),
      ]),
    );
    await enviar(n).expect(200);
  });
  it('detecta cambios de contenido durante la comprobación del proveedor', async () => {
    const n = await crear('video');
    await patch(n, {
      video_youtube_url: 'https://youtu.be/M7lc1UVf-VE',
    }).expect(200);
    await asociar(n).expect(200);
    verificar.mockImplementationOnce(async (url: string) => {
      await prisma.versionNoticia.update({
        where: { id_version_noticia: n.versiones[0].id_version_noticia },
        data: { titulo: 'Cambio simultáneo' },
      });
      return {
        ...normalizarYoutube(url),
        autor: 'Canal',
        verificado_en: new Date().toISOString(),
      };
    });
    await enviar(n).expect(409);
    expect(
      (
        await prisma.versionNoticia.findUniqueOrThrow({
          where: { id_version_noticia: n.versiones[0].id_version_noticia },
        })
      ).estado_trabajo,
    ).toBe('borrador');
  });
  it('vuelve a comprobar la categoría y la cuenta antes de confirmar el envío', async () => {
    const n = await crear('video');
    await patch(n, {
      video_youtube_url: 'https://youtu.be/M7lc1UVf-VE',
    }).expect(200);
    await asociar(n).expect(200);
    verificar.mockImplementationOnce(async (url: string) => {
      await prisma.categoria.update({
        where: { id_categoria: categoria },
        data: { activo: false },
      });
      return {
        ...normalizarYoutube(url),
        autor: 'Canal',
        verificado_en: new Date().toISOString(),
      };
    });
    await enviar(n).expect(400);
    await prisma.categoria.update({
      where: { id_categoria: categoria },
      data: { activo: true },
    });
    await prisma.usuario.update({
      where: { id_usuario: usuarios[0] },
      data: { activo: false },
    });
    await enviar(n).expect(403);
  });
  it('conserva una versión pública anterior al enviar una corrección autorizada', async () => {
    const n = await crear();
    const original = await prisma.versionNoticia.findUniqueOrThrow({
      where: { id_version_noticia: n.versiones[0].id_version_noticia },
    });
    await prisma.versionNoticia.update({
      where: { id_version_noticia: original.id_version_noticia },
      data: { estado_trabajo: 'cerrada' },
    });
    await prisma.noticia.update({
      where: { id_noticia: n.id_noticia },
      data: {
        id_version_publica: original.id_version_noticia,
        estado_publicacion: 'publicada',
      },
    });
    const nueva = await prisma.versionNoticia.create({
      data: {
        id_noticia: n.id_noticia,
        numero: 2,
        titulo: 'Corrección autorizada',
        resumen_breve: 'Nuevo resumen',
        cuerpo_html: '<p>Texto corregido</p>',
        formato: 'nota',
        id_seccion: seccion,
        id_categoria: categoria,
        modalidad_propuesta: 'inmediata',
        autores: {
          create: {
            id_firma_editorial: firma,
            posicion: 1,
            nombre_publico_autor: 'Firma de prueba',
          },
        },
      },
    });
    await enviar(n).expect(409);
    const r = await enviar(n, 'editor', nueva.id_version_noticia).expect(200);
    expect(leerRespuesta(r).estado_publicacion).toBe('publicada');
    expect(leerRespuesta(r).id_version_publica).toBe(
      original.id_version_noticia,
    );
    expect(
      (
        await prisma.versionNoticia.findUniqueOrThrow({
          where: { id_version_noticia: original.id_version_noticia },
        })
      ).titulo,
    ).toBe(original.titulo);
  });
  it('revierte estado, fechas e historial si falla el registro del evento', async () => {
    const n = await crear();
    const antes = await prisma.versionNoticia.findUniqueOrThrow({
      where: { id_version_noticia: n.versiones[0].id_version_noticia },
    });
    const transaccion = prisma.$transaction.bind(
      prisma,
    ) as typeof prisma.$transaction;
    const ejecutar = (
      operacion: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) =>
      transaccion(async (tx: Prisma.TransactionClient) => {
        const evento = jest
          .spyOn(tx.eventoHistorial, 'create')
          .mockRejectedValueOnce(new Error('Fallo de auditoría'));
        try {
          return await operacion(tx);
          await prisma.usuario.delete({ where: { id_usuario: responsable } });
        } finally {
          evento.mockRestore();
        }
      });
    const espia = jest
      .spyOn(prisma, '$transaction')
      .mockImplementationOnce(ejecutar);
    await enviar(n).expect(500);
    espia.mockRestore();
    const despues = await prisma.versionNoticia.findUniqueOrThrow({
      where: { id_version_noticia: n.versiones[0].id_version_noticia },
    });
    expect(despues.estado_trabajo).toBe(antes.estado_trabajo);
    expect(despues.enviada_en).toBeNull();
    expect(despues.actualizada_en).toEqual(antes.actualizada_en);
  });
  it('valida filtros y páginas sin exponer temas de otro Editor', async () => {
    const n = await crear();
    await enviar(n).expect(200);
    const otro = await api()
      .get('/api/noticias/mis-temas')
      .set('x-cuenta-prueba', 'otro')
      .expect(200);
    expect(leerRespuesta(otro).total).toBe(0);
    await api()
      .get('/api/noticias/mis-temas?estado_trabajo=desconocido')
      .set('x-cuenta-prueba', 'editor')
      .expect(400);
    await api()
      .get(`/api/noticias/${n.id_noticia}/historial?limite=0`)
      .set('x-cuenta-prueba', 'editor')
      .expect(400);
    const r = await api()
      .get(`/api/noticias/${n.id_noticia}/historial?pagina=999&limite=1`)
      .set('x-cuenta-prueba', 'editor')
      .expect(200);
    expect(leerRespuesta(r).elementos).toEqual([]);
    expect(leerRespuesta(r).total).toBeGreaterThan(0);
  });
});
