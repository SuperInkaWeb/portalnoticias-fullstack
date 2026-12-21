import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PublicoModule } from '../src/publico/publico.module';
import { SupervisionModule } from '../src/supervision/supervision.module';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { YoutubeService } from '../src/noticias/youtube.service';
import { normalizarYoutube } from '../src/noticias/youtube';
import { configurarApi } from '../src/configurar-api';

type Tema = {
  id_noticia: string;
  slug: string;
  versiones: { id_version_noticia: string }[];
};
type Publicacion = {
  id_noticia: string;
  slug: string;
  titulo: string;
  publicada_en: string;
  formato: string;
  cuerpo_html: string | null;
  portada: { url: string; credito: string; texto_alternativo: string } | null;
  autores: {
    nombre_publico_autor: string;
    posicion: number;
    biografia?: string;
    foto?: { url: string } | null;
  }[];
  imagenes: { funcion: string; orden: number; credito: string }[];
  video_principal: { url: string; url_insercion: string } | null;
  fuentes: string | null;
  seccion: { nombre_seccion: string };
  categoria: { nombre_categoria: string };
};
type Pagina = {
  pagina: number;
  limite: number;
  total: number;
  total_paginas: number;
  elementos: Publicacion[];
};
const leer = <T>(r: { body: unknown }) => r.body as T;
const conPostgres =
  process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;
conPostgres('Día 16: API pública y vigencia con PostgreSQL', () => {
  let app: INestApplication<App>, prisma: PrismaService;
  const editor = randomUUID(),
    supervisor = randomUUID(),
    seccion = randomUUID(),
    categoria = randomUUID(),
    firma = randomUUID(),
    firma2 = randomUUID(),
    imagenes = [randomUUID(), randomUUID()];
  const consultarCuenta = jest.fn((_i: string, _s: string, token: string) => ({
    id_usuario: token === 'editor' ? editor : supervisor,
    nombre: 'Prueba pública',
    rol: token,
  }));
  const api = () => request(app.getHttpServer());
  const publico = '/api/publico/noticias';
  const lista = () => publico + '?id_seccion=' + seccion;
  const idVersion = (n: Tema) => n.versiones[0].id_version_noticia;
  const guardar = (n: Tema, datos: object) =>
    api()
      .patch('/api/noticias/' + n.id_noticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send(datos);
  const enviar = (n: Tema) =>
    api()
      .post('/api/noticias/' + n.id_noticia + '/enviar-revision')
      .set('x-cuenta-prueba', 'editor')
      .send({ id_version_noticia: idVersion(n) });
  const aprobar = (n: Tema, datos: object = {}) =>
    api()
      .post('/api/supervision/noticias/' + n.id_noticia + '/aprobar')
      .set('x-cuenta-prueba', 'supervisor')
      .send({
        id_version_noticia: idVersion(n),
        modalidad_autorizada: 'inmediata',
        ...datos,
      });
  async function crear(
    formato = 'nota',
    estado: 'borrador' | 'pendiente' | 'publicada' = 'publicada',
    campos: object = {},
  ) {
    const n = leer<Tema>(
      await api()
        .post('/api/noticias/borradores')
        .set('x-cuenta-prueba', 'editor')
        .send({ titulo: 'Noticia pública ' + randomUUID(), formato })
        .expect(201),
    );
    await guardar(n, {
      resumen_breve: 'Resumen público.',
      cuerpo_html: '<p>Contenido visible de la noticia.</p>',
      fuentes: 'Entrevistas con los organizadores.',
      id_seccion: seccion,
      id_categoria: categoria,
      id_firmas_autoras: [firma, firma2],
      modalidad_propuesta: 'inmediata',
      ...(formato === 'video'
        ? { video_youtube_url: 'https://youtu.be/AbCdEfGhI01' }
        : {}),
      ...campos,
    }).expect(200);
    if (['video', 'galeria'].includes(formato)) {
      const usos = [
        {
          id_recurso_multimedia: imagenes[0],
          funcion: 'portada',
          texto_alternativo: 'Familias en la feria',
          credito: 'Crédito aprobado',
        },
      ];
      const galeria =
        formato === 'galeria'
          ? imagenes.map((id, i) => ({
              id_recurso_multimedia: id,
              funcion: 'galeria',
              orden: i + 1,
              texto_alternativo: 'Fotografía ' + (i + 1),
              credito: 'Crédito aprobado',
            }))
          : [];
      await api()
        .put(
          '/api/noticias/' +
            n.id_noticia +
            '/versiones/' +
            idVersion(n) +
            '/imagenes',
        )
        .set('x-cuenta-prueba', 'editor')
        .send({ imagenes: [...usos, ...galeria] })
        .expect(200);
    }
    if (estado !== 'borrador') await enviar(n).expect(200);
    if (estado === 'publicada') await aprobar(n).expect(200);
    return n;
  }
  async function limpiar() {
    const propias = { id_usuario_editor: editor };
    await prisma.noticia.updateMany({
      where: propias,
      data: { id_version_publica: null },
    });
    await prisma.eventoHistorial.deleteMany({ where: { noticia: propias } });
    await prisma.programacionPublicacion.deleteMany({
      where: { noticia: propias },
    });
    await prisma.noticiaDestacada.deleteMany({ where: { noticia: propias } });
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
  }
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [PublicoModule, SupervisionModule],
    })
      .overrideProvider(AccesoService)
      .useValue({ consultarCuenta })
      .overrideProvider(YoutubeService)
      .useValue({
        verificar: (url: string) =>
          Promise.resolve({
            ...normalizarYoutube(url),
            autor: 'Canal de prueba',
            verificado_en: new Date().toISOString(),
          }),
      })
      .compile();
    prisma = modulo.get(PrismaService);
    const roles = await prisma.rol.findMany();
    for (const [id, codigo] of [
      [editor, 'editor'],
      [supervisor, 'supervisor'],
    ])
      await prisma.usuario.create({
        data: {
          id_usuario: id,
          id_rol: roles.find((r) => r.codigo === codigo)!.id_rol,
          nombre_usuario: 'PRIVADO-USUARIO-' + id,
          correo: id + '@prueba.invalid',
          activo: true,
        },
      });
    await prisma.seccion.create({
      data: {
        id_seccion: seccion,
        nombre_seccion: 'Sección pública ' + seccion,
        orden: 999,
      },
    });
    await prisma.categoria.create({
      data: {
        id_categoria: categoria,
        id_seccion: seccion,
        nombre_categoria: 'Comunidad',
        orden: 999,
      },
    });
    await prisma.recursoMultimedia.createMany({
      data: imagenes.map((id) => ({
        id_recurso_multimedia: id,
        id_usuario_registrador: editor,
        tipo: 'imagen',
        proveedor: 'cloudinary',
        espacio_proveedor: 'prueba-dia16',
        identificador_externo: id,
        ubicacion:
          'https://res.cloudinary.com/demo/image/upload/' + id + '.jpg',
        formato: 'jpeg',
        ancho_px: 1280,
        alto_px: 720,
        tamano_bytes: 20000,
        credito_origen: 'Crédito de biblioteca',
      })),
    });
    await prisma.firmaEditorial.createMany({
      data: [
        {
          id_firma_editorial: firma,
          nombre_publico_firma: 'Ana, firma pública',
          biografia: 'Periodista cultural',
          id_recurso_foto: imagenes[0],
        },
        {
          id_firma_editorial: firma2,
          nombre_publico_firma: 'Luis, coautor público',
        },
      ],
    });
    await prisma.usuario.update({
      where: { id_usuario: editor },
      data: { id_supervisor: supervisor },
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
    await limpiar();
    consultarCuenta.mockClear();
    await prisma.seccion.update({
      where: { id_seccion: seccion },
      data: { activo: true },
    });
    await prisma.categoria.update({
      where: { id_categoria: categoria },
      data: { activo: true },
    });
    await prisma.firmaEditorial.update({
      where: { id_firma_editorial: firma },
      data: {
        nombre_publico_firma: 'Ana, firma pública',
        biografia: 'Periodista cultural',
        activo: true,
      },
    });
  });
  afterAll(async () => {
    try {
      await limpiar();
      await prisma.firmaEditorial.deleteMany({
        where: { id_firma_editorial: { in: [firma, firma2] } },
      });
      await prisma.recursoMultimedia.deleteMany({
        where: { id_usuario_registrador: editor },
      });
      await prisma.categoria.delete({ where: { id_categoria: categoria } });
      await prisma.seccion.delete({ where: { id_seccion: seccion } });
      await prisma.usuario.deleteMany({
        where: { id_usuario: { in: [editor, supervisor] } },
      });
    } finally {
      await app.close();
    }
  });

  it('expone el flujo aprobado por Supervisor sin cuenta, cookie ni consultas a Auth0', async () => {
    const n = await crear();
    consultarCuenta.mockClear();
    const r = await api()
      .get(publico + '/' + n.slug)
      .expect(200);
    const d = leer<Publicacion>(r);
    expect(d).toMatchObject({
      slug: n.slug,
      formato: 'nota',
      cuerpo_html: '<p>Contenido visible de la noticia.</p>',
      fuentes: 'Entrevistas con los organizadores.',
    });
    expect(d.titulo).toContain('Noticia pública');
    expect(d.publicada_en).not.toBeNull();
    expect(r.headers['cache-control']).toBe('no-store');
    const l = await api().get(lista()).expect(200);
    expect(leer<Pagina>(l).total).toBe(1);
    expect(l.headers['cache-control']).toBe('no-store');
    expect(consultarCuenta).not.toHaveBeenCalled();
    expect(Object.keys(leer<Pagina>(l).elementos[0])).not.toContain(
      'cuerpo_html',
    );
  });
  it.each(['nota', 'video', 'galeria', 'columna'])(
    'entrega la presentación pública del formato %s',
    async (formato) => {
      const n = await crear(formato);
      const d = leer<Publicacion>(
        await api()
          .get(publico + '/' + n.slug)
          .expect(200),
      );
      expect(d.formato).toBe(formato);
      expect(d.autores.map((a) => a.nombre_publico_autor)).toEqual([
        'Ana, firma pública',
        'Luis, coautor público',
      ]);
      if (formato === 'video') {
        expect(d.video_principal).toEqual({
          url: 'https://www.youtube.com/watch?v=AbCdEfGhI01',
          url_insercion: 'https://www.youtube.com/embed/AbCdEfGhI01',
        });
        expect(d.portada?.credito).toBe('Crédito aprobado');
      }
      if (formato === 'galeria') {
        expect(
          d.imagenes.filter((i) => i.funcion === 'galeria').map((i) => i.orden),
        ).toEqual([1, 2]);
        expect(d.portada?.texto_alternativo).toBe('Familias en la feria');
      }
      if (formato === 'columna') {
        expect(d.autores[0].biografia).toBe('Periodista cultural');
        expect(d.autores[0].foto?.url).toMatch(/^\/api\/publico\/imagenes\//);
      }
      if (formato === 'nota') expect(d.portada).toBeNull();
    },
  );
  it.each(['borrador', 'pendiente'] as const)(
    'oculta una noticia en %s del listado y del detalle',
    async (estado) => {
      const n = await crear('nota', estado);
      await api()
        .get(publico + '/' + n.slug)
        .expect(404);
      expect(leer<Pagina>(await api().get(lista()).expect(200)).total).toBe(0);
    },
  );
  it('oculta las devoluciones sin revelar sus observaciones', async () => {
    const n = await crear('nota', 'pendiente');
    await api()
      .post('/api/supervision/noticias/' + n.id_noticia + '/devolver')
      .set('x-cuenta-prueba', 'supervisor')
      .send({
        id_version_noticia: idVersion(n),
        observaciones: 'PRIVADO-OBSERVACIONES',
      })
      .expect(200);
    const r = await api()
      .get(publico + '/' + n.slug)
      .expect(404);
    expect(JSON.stringify(r.body)).not.toContain('PRIVADO');
    expect(leer<Pagina>(await api().get(lista()).expect(200)).total).toBe(0);
  });
  it.each(['programada', 'despublicada', 'expirada', 'sin_publicar'])(
    'oculta el estado de publicación %s incluso con versión aprobada',
    async (estado) => {
      const n = await crear();
      await prisma.noticia.update({
        where: { id_noticia: n.id_noticia },
        data: { estado_publicacion: estado },
      });
      await api()
        .get(publico + '/' + n.slug)
        .expect(404);
      expect(leer<Pagina>(await api().get(lista()).expect(200)).total).toBe(0);
    },
  );
  it('oculta Papelera aunque conserve un puntero público', async () => {
    const n = await crear();
    await prisma.noticia.update({
      where: { id_noticia: n.id_noticia },
      data: { enviada_papelera_en: new Date() },
    });
    await api()
      .get(publico + '/' + n.slug)
      .expect(404);
    expect(leer<Pagina>(await api().get(lista()).expect(200)).total).toBe(0);
  });
  it.each([
    'sin_aprobacion',
    'sin_puntero',
    'version_pendiente',
    'fecha_nula',
    'fecha_futura',
  ])('rechaza datos públicos inconsistentes: %s', async (caso) => {
    const n = await crear();
    if (caso === 'sin_aprobacion')
      await prisma.revisionEditorial.deleteMany({
        where: { id_version_noticia: idVersion(n) },
      });
    if (caso === 'sin_puntero')
      await prisma.noticia.update({
        where: { id_noticia: n.id_noticia },
        data: { id_version_publica: null },
      });
    if (caso === 'version_pendiente')
      await prisma.versionNoticia.update({
        where: { id_version_noticia: idVersion(n) },
        data: { estado_trabajo: 'pendiente_aprobacion' },
      });
    if (caso === 'fecha_nula' || caso === 'fecha_futura')
      await prisma.noticia.update({
        where: { id_noticia: n.id_noticia },
        data: {
          publicada_en:
            caso === 'fecha_nula' ? null : new Date(Date.now() + 86400000),
        },
      });
    await api()
      .get(publico + '/' + n.slug)
      .expect(404);
    expect(leer<Pagina>(await api().get(lista()).expect(200)).total).toBe(0);
  });
  it('oculta la vigencia vencida sin esperar al job y mantiene una futura', async () => {
    const n = await crear();
    await prisma.noticia.update({
      where: { id_noticia: n.id_noticia },
      data: { retiro_programado_en: new Date(Date.now() + 86400000) },
    });
    await api()
      .get(publico + '/' + n.slug)
      .expect(200);
    await prisma.noticia.update({
      where: { id_noticia: n.id_noticia },
      data: { retiro_programado_en: new Date() },
    });
    await api()
      .get(publico + '/' + n.slug)
      .expect(404);
    expect(leer<Pagina>(await api().get(lista()).expect(200)).total).toBe(0);
    expect(
      (
        await prisma.noticia.findUniqueOrThrow({
          where: { id_noticia: n.id_noticia },
        })
      ).estado_publicacion,
    ).toBe('publicada');
  });
  it('no adelanta una autorización programada aunque el puntero se asigne incorrectamente', async () => {
    const n = await crear('nota', 'pendiente');
    await aprobar(n, {
      modalidad_autorizada: 'programada',
      publicacion_autorizada_en: new Date(Date.now() + 86400000).toISOString(),
    }).expect(200);
    await prisma.noticia.update({
      where: { id_noticia: n.id_noticia },
      data: {
        estado_publicacion: 'publicada',
        id_version_publica: idVersion(n),
        publicada_en: new Date(),
      },
    });
    await api()
      .get(publico + '/' + n.slug)
      .expect(404);
  });
  it('conserva la versión pública y sus firmas durante una corrección privada', async () => {
    const n = await crear();
    const antes = leer<Publicacion>(
      await api()
        .get(publico + '/' + n.slug)
        .expect(200),
    );
    await prisma.versionNoticia.create({
      data: {
        id_noticia: n.id_noticia,
        numero: 2,
        titulo: 'PRIVADO-TITULO-CORRECCION',
        resumen_breve: 'PRIVADO-RESUMEN',
        cuerpo_html: '<p>PRIVADO-CUERPO</p>',
        formato: 'nota',
        estado_trabajo: 'borrador',
        id_seccion: seccion,
        id_categoria: categoria,
      },
    });
    await prisma.firmaEditorial.update({
      where: { id_firma_editorial: firma },
      data: {
        nombre_publico_firma: 'Nombre modificado en biblioteca',
        biografia: 'Biografía nueva',
      },
    });
    const r = await api()
      .get(publico + '/' + n.slug)
      .expect(200);
    const d = leer<Publicacion>(r);
    expect(d.titulo).toBe(antes.titulo);
    expect(d.publicada_en).toBe(antes.publicada_en);
    expect(d.autores[0]).toMatchObject({
      nombre_publico_autor: 'Ana, firma pública',
      biografia: 'Periodista cultural',
    });
    expect(JSON.stringify(r.body)).not.toContain('PRIVADO');
    expect(
      JSON.stringify((await api().get(lista()).expect(200)).body),
    ).not.toContain('PRIVADO');
  });
  it('no publica campos editoriales internos ni credenciales en las respuestas', async () => {
    const n = await crear();
    const r = leer<Publicacion>(
      await api()
        .get(publico + '/' + n.slug)
        .expect(200),
    );
    const internos = [
      'versiones',
      'revisiones',
      'revision',
      'estado_trabajo',
      'observaciones',
      'contenido_evaluado',
      'eventos',
      'id_usuario_editor',
      'id_usuario_supervisor',
      'correo',
      'id_version_publica',
      'id_version_noticia',
      'identificador_externo',
      'espacio_proveedor',
      'modalidad_propuesta',
    ];
    function revisar(obj: unknown) {
      if (Array.isArray(obj)) obj.forEach(revisar);
      else if (obj !== null && typeof obj === 'object')
        for (const [k, v] of Object.entries(obj)) {
          expect(internos).not.toContain(k);
          revisar(v);
        }
    }
    revisar(r);
    revisar(leer<Pagina>(await api().get(lista()).expect(200)));
    expect(JSON.stringify(r)).not.toContain('PRIVADO-USUARIO');
  });
  it('ocultar portada en tarjeta no la borra del detalle', async () => {
    const n = await crear('video', 'publicada', {
      mostrar_portada_en_tarjeta: false,
    });
    expect(
      leer<Pagina>(await api().get(lista()).expect(200)).elementos[0].portada,
    ).toBeNull();
    expect(
      leer<Publicacion>(
        await api()
          .get(publico + '/' + n.slug)
          .expect(200),
      ).portada,
    ).not.toBeNull();
  });
  it('mantiene referencias históricas aunque se desactiven los catálogos', async () => {
    const n = await crear();
    await prisma.seccion.update({
      where: { id_seccion: seccion },
      data: { activo: false },
    });
    await prisma.categoria.update({
      where: { id_categoria: categoria },
      data: { activo: false },
    });
    const d = leer<Publicacion>(
      await api()
        .get(publico + '/' + n.slug)
        .expect(200),
    );
    expect(d.categoria.nombre_categoria).toBe('Comunidad');
    expect(leer<Pagina>(await api().get(lista()).expect(200)).total).toBe(1);
  });
  it('pagina de diez en diez por defecto, filtra la versión pública y ordena por fecha real', async () => {
    const a = await crear('nota'),
      b = await crear('columna');
    await prisma.noticia.update({
      where: { id_noticia: a.id_noticia },
      data: { publicada_en: new Date('2026-01-01T10:00:00Z') },
    });
    const p = leer<Pagina>(await api().get(lista()).expect(200));
    expect(p.limite).toBe(10);
    expect(p.elementos.map((n) => n.id_noticia)).toEqual([
      b.id_noticia,
      a.id_noticia,
    ]);
    const filtrada = leer<Pagina>(
      await api()
        .get(lista() + '&id_categoria=' + categoria + '&formato=nota&limite=1')
        .expect(200),
    );
    expect(filtrada.total).toBe(1);
    expect(filtrada.elementos[0].id_noticia).toBe(a.id_noticia);
    const vacia = leer<Pagina>(
      await api()
        .get(lista() + '&pagina=99&limite=1')
        .expect(200),
    );
    expect(vacia.total).toBe(2);
    expect(vacia.elementos).toEqual([]);
  });
  it('desempata publicaciones con la misma fecha de manera estable', async () => {
    const a = await crear(),
      b = await crear();
    await prisma.noticia.updateMany({
      where: { id_usuario_editor: editor },
      data: { publicada_en: new Date('2026-01-01T10:00:00Z') },
    });
    const p1 = leer<Pagina>(
      await api()
        .get(lista() + '&limite=1&pagina=1')
        .expect(200),
    );
    const p2 = leer<Pagina>(
      await api()
        .get(lista() + '&limite=1&pagina=2')
        .expect(200),
    );
    expect([p1.elementos[0].id_noticia, p2.elementos[0].id_noticia]).toEqual(
      [a.id_noticia, b.id_noticia].sort(),
    );
  });
  it.each([
    'pagina=0',
    'pagina=1.5',
    'limite=101',
    'limite=-1',
    'id_seccion=mal',
    'id_categoria=mal',
    'formato=otro',
    'id_usuario_editor=123',
    'estado_trabajo=borrador',
    'limite=1&limite=2',
  ])('valida los parámetros públicos: %s', async (q) => {
    await api()
      .get(publico + '?' + q)
      .expect(400);
  });
  it('devuelve una página vacía válida y un 404 indistinguible para slug oculto o inexistente', async () => {
    const n = await crear('nota', 'borrador');
    const oculta = await api()
      .get(publico + '/' + n.slug)
      .expect(404);
    const ausente = await api()
      .get(publico + '/noticia-inexistente')
      .expect(404);
    expect(oculta.body).toEqual(ausente.body);
    const p = leer<Pagina>(await api().get(lista()).expect(200));
    expect(p).toMatchObject({
      pagina: 1,
      limite: 10,
      total: 0,
      total_paginas: 0,
      elementos: [],
    });
    await api()
      .get(publico + '/SLUG-INVALIDO')
      .expect(404);
  });
  it('sanea HTML y omite recursos con direcciones inseguras al entregar contenido', async () => {
    const n = await crear('video');
    await prisma.versionNoticia.update({
      where: { id_version_noticia: idVersion(n) },
      data: {
        cuerpo_html:
          '<script>alert("XSS")</script><iframe src="https://privado.invalid/video"></iframe><p onclick="alert(1)">Texto permitido.</p>',
      },
    });
    await prisma.recursoMultimedia.update({
      where: { id_recurso_multimedia: imagenes[0] },
      data: { ubicacion: 'https://privado.invalid/imagen.jpg' },
    });
    const d = leer<Publicacion>(
      await api()
        .get(publico + '/' + n.slug)
        .expect(200),
    );
    expect(d.cuerpo_html).toBe('<p>Texto permitido.</p>');
    expect(d.portada).toBeNull();
    expect(d.imagenes).toEqual([]);
    expect(d.autores[0].foto).toBeNull();
    await prisma.recursoMultimedia.update({
      where: { id_recurso_multimedia: imagenes[0] },
      data: {
        ubicacion:
          'https://res.cloudinary.com/demo/image/upload/' +
          imagenes[0] +
          '.jpg',
      },
    });
  });
  it('no admite publicación ni edición a través de las rutas públicas', async () => {
    const n = await crear();
    await api()
      .post(publico + '/' + n.slug)
      .send({ titulo: 'Cambio' })
      .expect(404);
    await api()
      .patch(publico + '/' + n.slug)
      .send({ titulo: 'Cambio' })
      .expect(404);
  });

  describe('Día 21: búsqueda pública', () => {
    const buscar = (q: string, extra = '') =>
      api().get(lista() + '&q=' + encodeURIComponent(q) + extra);
    it('busca palabras en título, resumen y cuerpo y prioriza el título', async () => {
      const cuerpo = await crear('nota', 'publicada', {
        titulo: 'Observación de estrellas',
        cuerpo_html: '<p>Astronomía para todos.</p>',
      });
      const resumen = await crear('nota', 'publicada', {
        titulo: 'Encuentro científico',
        resumen_breve: 'Astronomía para todos.',
      });
      const titulo = await crear('nota', 'publicada', {
        titulo: 'Astronomía para todos',
      });
      const p = leer<Pagina>(await buscar('astronomía').expect(200));
      expect(p.total).toBe(3);
      expect(p.elementos.map((n) => n.id_noticia)).toEqual([
        titulo.id_noticia,
        resumen.id_noticia,
        cuerpo.id_noticia,
      ]);
    });
    it('comprende palabras españolas sin depender de mayúsculas o tildes', async () => {
      const n = await crear('nota', 'publicada', {
        titulo: 'Astronomía y observaciones',
      });
      expect(
        leer<Pagina>(await buscar('ASTRONOMIA').expect(200)).elementos.map(
          (x) => x.id_noticia,
        ),
      ).toContain(n.id_noticia);
    });
    it('mantiene consultas con signos y contenido SQL como texto, sin ampliar resultados', async () => {
      await crear();
      const p = leer<Pagina>(
        await buscar("zzinexistente'; DROP TABLE noticia; --").expect(200),
      );
      expect(p.total).toBe(0);
      expect(leer<Pagina>(await api().get(lista()).expect(200)).total).toBe(1);
    });
    it('no convierte etiquetas HTML en palabras de búsqueda', async () => {
      await crear('nota', 'publicada', {
        cuerpo_html:
          '<blockquote><strong>Encuentro cultural</strong></blockquote>',
      });
      expect(leer<Pagina>(await buscar('blockquote').expect(200)).total).toBe(
        0,
      );
      expect(leer<Pagina>(await buscar('cultural').expect(200)).total).toBe(1);
    });
    it('pagina resultados relevantes sin duplicarlos y combina sección, categoría y formato', async () => {
      const a = await crear('nota', 'publicada', {
        titulo: 'Observatorio lunar',
      });
      const b = await crear('nota', 'publicada', {
        titulo: 'Observatorio lunar',
      });
      await crear('columna', 'publicada', { titulo: 'Observatorio lunar' });
      const filtros = '&formato=nota&id_categoria=' + categoria + '&limite=1';
      const p1 = leer<Pagina>(
        await buscar('observatorio', filtros + '&pagina=1').expect(200),
      );
      const p2 = leer<Pagina>(
        await buscar('observatorio', filtros + '&pagina=2').expect(200),
      );
      expect(p1.total).toBe(2);
      expect(p1.total_paginas).toBe(2);
      expect(
        new Set([p1.elementos[0].id_noticia, p2.elementos[0].id_noticia]),
      ).toEqual(new Set([a.id_noticia, b.id_noticia]));
      expect(
        leer<Pagina>(
          await api()
            .get(publico + '?q=observatorio&id_seccion=' + randomUUID())
            .expect(200),
        ).total,
      ).toBe(0);
    });
    it('excluye borradores, pendientes, retiradas y vencidas de la búsqueda', async () => {
      await crear('nota', 'borrador', { titulo: 'Observatorio reservado' });
      await crear('nota', 'pendiente', { titulo: 'Observatorio reservado' });
      const retirada = await crear('nota', 'publicada', {
        titulo: 'Observatorio retirado',
      });
      const vencida = await crear('nota', 'publicada', {
        titulo: 'Observatorio vencido',
      });
      await prisma.noticia.update({
        where: { id_noticia: retirada.id_noticia },
        data: { estado_publicacion: 'despublicada' },
      });
      await prisma.noticia.update({
        where: { id_noticia: vencida.id_noticia },
        data: { retiro_programado_en: new Date(Date.now() - 1000) },
      });
      expect(leer<Pagina>(await buscar('observatorio').expect(200)).total).toBe(
        0,
      );
    });
    it('busca exclusivamente en la versión pública aunque exista una corrección privada', async () => {
      const n = await crear('nota', 'publicada', {
        titulo: 'Observatorio visible',
      });
      await prisma.versionNoticia.create({
        data: {
          id_noticia: n.id_noticia,
          numero: 2,
          titulo: 'Palabrasecreta',
          estado_trabajo: 'borrador',
        },
      });
      expect(
        leer<Pagina>(await buscar('palabrasecreta').expect(200)).total,
      ).toBe(0);
      expect(leer<Pagina>(await buscar('observatorio').expect(200)).total).toBe(
        1,
      );
    });
    it('aplica desde inclusivo y hasta exclusivo sobre la fecha real de publicación', async () => {
      const n = await crear('nota', 'publicada', {
        titulo: 'Observatorio de ayer',
      });
      const instante = new Date(Date.now() - 3 * 86400000);
      await prisma.noticia.update({
        where: { id_noticia: n.id_noticia },
        data: { publicada_en: instante },
      });
      const rango =
        '&desde=' +
        encodeURIComponent(instante.toISOString()) +
        '&hasta=' +
        encodeURIComponent(new Date(instante.getTime() + 1000).toISOString());
      expect(
        leer<Pagina>(await buscar('observatorio', rango).expect(200)).total,
      ).toBe(1);
      expect(
        leer<Pagina>(
          await buscar(
            'observatorio',
            '&hasta=' + encodeURIComponent(instante.toISOString()),
          ).expect(200),
        ).total,
      ).toBe(0);
      expect(
        leer<Pagina>(
          await api()
            .get(lista() + rango)
            .expect(200),
        ).total,
      ).toBe(1);
      expect(
        leer<Pagina>(await buscar('observatorio', '&periodo=24h').expect(200))
          .total,
      ).toBe(0);
      expect(
        leer<Pagina>(await buscar('observatorio', '&periodo=7d').expect(200))
          .total,
      ).toBe(1);
      expect(
        leer<Pagina>(await buscar('observatorio', '&periodo=30d').expect(200))
          .total,
      ).toBe(1);
    });
    it.each([
      'q=',
      'q=+++',
      'q=' + 'x'.repeat(201),
      'q=uno&q=dos',
      'periodo=1h',
      'desde=2026-02-30T00:00:00Z',
      'desde=2026-01-01',
      'desde=2026-01-01T00:00:00',
      'desde=2026-01-03T00:00:00Z&hasta=2026-01-01T00:00:00Z',
      'periodo=7d&desde=2026-01-01T00:00:00Z',
    ])('rechaza filtros de búsqueda inválidos: %s', async (q) => {
      await api()
        .get(publico + '?' + q)
        .expect(400);
    });
    it.each(['la de el', 'zzsincoincidencias', '!!!'])(
      'responde sin resultados para %s',
      async (q) => {
        const p = leer<Pagina>(await buscar(q).expect(200));
        expect(p.total).toBe(0);
        expect(p.elementos).toEqual([]);
      },
    );
  });
  describe('Portada dinámica del día 19', () => {
    type Portada = {
      destacados: (Publicacion & { posicion: number })[];
      secciones: {
        id_seccion: string;
        noticias: Publicacion[];
      }[];
    };
    const portada = () => api().get('/api/publico/portada');
    const destacar = (n: Tema, posicion: number) =>
      prisma.noticiaDestacada.create({
        data: {
          id_noticia: n.id_noticia,
          id_usuario_supervisor: supervisor,
          posicion,
        },
      });
    it('responde sin sesión y mantiene vacía la portada sin inventar contenido', async () => {
      const p = leer<Portada>(
        await portada().expect(200).expect('Cache-Control', 'no-store'),
      );
      expect(p.destacados).toEqual([]);
      expect(p.secciones).toEqual([]);
      expect(consultarCuenta).not.toHaveBeenCalled();
    });
    it('ordena los destacados por su posición confirmada y excluye los desactivados', async () => {
      const a = await crear(),
        b = await crear(),
        c = await crear();
      await destacar(a, 4);
      await destacar(b, 1);
      await prisma.noticiaDestacada.create({
        data: {
          id_noticia: c.id_noticia,
          id_usuario_supervisor: supervisor,
          posicion: 2,
          activo: false,
          finalizada_en: new Date(),
        },
      });
      const p = leer<Portada>(await portada().expect(200));
      expect(p.destacados.map((n) => n.id_noticia)).toEqual([
        b.id_noticia,
        a.id_noticia,
      ]);
      expect(p.destacados.map((n) => n.posicion)).toEqual([1, 4]);
    });
    it('agrupa cuatro publicaciones recientes por sección con imágenes, firmas y resumen públicos', async () => {
      const temas: Tema[] = [];
      for (let i = 0; i < 6; i++) {
        const n = await crear();
        temas.push(n);
        await prisma.noticia.update({
          where: { id_noticia: n.id_noticia },
          data: { publicada_en: new Date(Date.now() - (i + 1) * 60000) },
        });
      }
      const p = leer<Portada>(await portada().expect(200));
      const bloque = p.secciones.find((s) => s.id_seccion === seccion)!;
      expect(bloque.noticias.map((n) => n.id_noticia)).toEqual(
        temas.slice(0, 4).map((n) => n.id_noticia),
      );
      expect(bloque.noticias[0].autores[0].nombre_publico_autor).toBe(
        'Ana, firma pública',
      );
      expect(bloque.noticias[0]).toHaveProperty('resumen_breve');
      expect(bloque.noticias[0]).toHaveProperty('portada');
      expect(JSON.stringify(p)).not.toMatch(
        /id_usuario|correo|contenido_evaluado|observaciones|PRIVADO-USUARIO/,
      );
    });
    it('no filtra borradores, envíos pendientes, retiradas o vencidas en bloques ni destacados', async () => {
      const borrador = await crear('nota', 'borrador'),
        pendiente = await crear('nota', 'pendiente');
      const retirada = await crear(),
        vencida = await crear();
      await prisma.noticia.update({
        where: { id_noticia: retirada.id_noticia },
        data: { estado_publicacion: 'despublicada' },
      });
      await prisma.noticia.update({
        where: { id_noticia: vencida.id_noticia },
        data: { retiro_programado_en: new Date(Date.now() - 60000) },
      });
      await destacar(borrador, 1);
      await destacar(pendiente, 2);
      await destacar(retirada, 3);
      await destacar(vencida, 4);
      const p = leer<Portada>(await portada().expect(200));
      expect(p.destacados).toEqual([]);
      expect(p.secciones).toEqual([]);
    });
    it('no anticipa una publicación con fecha futura y no muestra noticias en papelera', async () => {
      const futura = await crear(),
        papelera = await crear();
      await prisma.noticia.update({
        where: { id_noticia: futura.id_noticia },
        data: { publicada_en: new Date(Date.now() + 60000) },
      });
      await prisma.noticia.update({
        where: { id_noticia: papelera.id_noticia },
        data: { enviada_papelera_en: new Date() },
      });
      const p = leer<Portada>(await portada().expect(200));
      expect(p.secciones).toEqual([]);
    });
    it('una sección desactivada deja de generar un bloque de portada', async () => {
      await crear();
      await prisma.seccion.update({
        where: { id_seccion: seccion },
        data: { activo: false },
      });
      const p = leer<Portada>(await portada().expect(200));
      expect(p.secciones.find((s) => s.id_seccion === seccion)).toBeUndefined();
    });
    it('una corrección pendiente no reemplaza la versión pública en portada', async () => {
      const n = await crear();
      await destacar(n, 1);
      await prisma.versionNoticia.create({
        data: {
          id_noticia: n.id_noticia,
          numero: 2,
          titulo: 'CORRECCION-PRIVADA',
          estado_trabajo: 'borrador',
        },
      });
      const p = leer<Portada>(await portada().expect(200));
      expect(JSON.stringify(p)).not.toContain('CORRECCION-PRIVADA');
      expect(p.destacados[0].id_noticia).toBe(n.id_noticia);
    });
  });
});
