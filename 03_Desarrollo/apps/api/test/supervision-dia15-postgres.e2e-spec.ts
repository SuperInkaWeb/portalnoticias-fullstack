import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Request, Response, NextFunction } from 'express';
import { SupervisionModule } from '../src/supervision/supervision.module';
import { PrismaService } from '../src/base-datos/prisma.service';
import { AccesoService } from '../src/acceso/acceso.service';
import { NoticiasService } from '../src/noticias/noticias.service';
import { Prisma } from '../src/generado/prisma/client';
import { configurarApi } from '../src/configurar-api';

type Tema = {
  id_noticia: string;
  id_version_publica: string | null;
  estado_publicacion: string;
  publicada_en: string | null;
  versiones: {
    id_version_noticia: string;
    estado_trabajo: string;
    titulo: string;
  }[];
  revision: {
    id_revision_editorial: string;
    decision: string;
    observaciones: string | null;
    contenido_evaluado: { titulo: string };
    publicacion_autorizada_en: string;
    retiro_autorizado_en: string | null;
  };
  revisiones: { decision: string }[];
  total: number;
  elementos: { id_noticia: string; motivo: string | null; accion: string }[];
  errores: { codigo: string }[];
};
const leer = (r: { body: unknown }) => r.body as Tema;
const conPostgres =
  process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;
conPostgres('Día 15: supervisión y decisiones con PostgreSQL', () => {
  let app: INestApplication<App>,
    prisma: PrismaService,
    noticias: NoticiasService;
  const editor = randomUUID(),
    supervisor = randomUUID(),
    segundo = randomUUID(), admin = randomUUID();
  const usuarios = [editor, supervisor, segundo, admin];
  const seccion = randomUUID(),
    categoria = randomUUID(),
    firma = randomUUID();
  const api = () => request(app.getHttpServer());
  const futuro = (min = 60) => new Date(Date.now() + min * 60000).toISOString();
  const base = (n: Tema) => '/api/supervision/noticias/' + n.id_noticia;
  const version = (n: Tema) => n.versiones[0].id_version_noticia;
  const aprobar = (n: Tema, datos: object = {}, token = 'supervisor') =>
    api()
      .post(base(n) + '/aprobar')
      .set('x-cuenta-prueba', token)
      .send({
        id_version_noticia: version(n),
        modalidad_autorizada: 'inmediata',
        ...datos,
      });
  const devolver = (n: Tema, datos: object = {}, token = 'supervisor') =>
    api()
      .post(base(n) + '/devolver')
      .set('x-cuenta-prueba', token)
      .send({
        id_version_noticia: version(n),
        observaciones: '  Aclarar el origen de la información.  ',
        ...datos,
      });
  const guardar = (n: Tema, datos: object) =>
    api()
      .patch('/api/noticias/' + n.id_noticia + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send(datos);
  const enviar = (n: Tema) =>
    api()
      .post('/api/noticias/' + n.id_noticia + '/enviar-revision')
      .set('x-cuenta-prueba', 'editor')
      .send({ id_version_noticia: version(n) });
  async function crear(enviada = true, datos: object = {}) {
    const n = leer(
      await api()
        .post('/api/noticias/borradores')
        .set('x-cuenta-prueba', 'editor')
        .send({ titulo: 'Tema supervisor día 15', formato: 'nota' })
        .expect(201),
    );
    await guardar(n, {
      resumen_breve: 'Resumen de la noticia.',
      cuerpo_html: '<p>Contenido para revisión editorial.</p>',
      id_seccion: seccion,
      id_categoria: categoria,
      id_firmas_autoras: [firma],
      modalidad_propuesta: 'inmediata',
      ...datos,
    }).expect(200);
    return enviada ? leer(await enviar(n).expect(200)) : n;
  }
  async function limpiar() {
    const propias = { id_usuario_editor: editor };
    await prisma.notificacion.deleteMany({ where: { id_usuario_destinatario: { in: usuarios } } });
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
      imports: [SupervisionModule],
    })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (_i: string, _s: string, token: string) => ({
          id_usuario:
            token === 'editor'
              ? editor
              : token === 'segundo'
                ? segundo
                : token === 'superadmin' ? admin : supervisor,
          nombre: 'Cuenta de prueba',
          rol: token === 'segundo' ? 'supervisor' : token,
        }),
      })
      .compile();
    prisma = modulo.get(PrismaService);
    noticias = modulo.get(NoticiasService);
    const roles = await prisma.rol.findMany();
    await prisma.usuario.createMany({
      data: usuarios.map((id_usuario, i) => ({
        id_usuario,
        id_rol: roles.find(
          (r) => r.codigo === (i === 0 ? 'editor' : i === 3 ? 'superadmin' : 'supervisor'),
        )!.id_rol,
        nombre_usuario: 'Prueba día 15 ' + i,
        activo: true,
      })),
    });
    await prisma.seccion.create({
      data: {
        id_seccion: seccion,
        nombre_seccion: 'Prueba supervisión ' + seccion,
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
    await prisma.firmaEditorial.create({
      data: { id_firma_editorial: firma, nombre_publico_firma: 'Firma día 15' },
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
    await prisma.categoria.update({
      where: { id_categoria: categoria },
      data: { activo: true },
    });
    await prisma.usuario.update({
      where: { id_usuario: supervisor },
      data: { activo: true },
    });
  });
  afterAll(async () => {
    try {
      await limpiar();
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

  it('lista y marca avisos propios sin exponer ni modificar los de otro destinatario', async () => {
    const noticia = await crear();
    const propio = await prisma.notificacion.create({ data: {
      id_usuario_destinatario: editor, id_noticia: noticia.id_noticia, tipo: 'solicitud_editorial_resuelta', mensaje: 'Aviso de prueba',
    } });
    const ajeno = await prisma.notificacion.create({ data: {
      id_usuario_destinatario: segundo, id_noticia: noticia.id_noticia, tipo: 'solicitud_editorial_resuelta', mensaje: 'Aviso ajeno',
    } });
    await api().get('/api/notificaciones').expect(401);
    await api().get('/api/notificaciones?filtro=no_leidas').set('x-cuenta-prueba','editor').expect(200)
      .expect(r => expect(r.body.elementos).toEqual(expect.arrayContaining([expect.objectContaining({ id_notificacion: propio.id_notificacion, href: '#noticia/' + noticia.id_noticia })])));
    await api().get('/api/notificaciones').set('x-cuenta-prueba','segundo').expect(200)
      .expect(r => expect(r.body.elementos).toEqual(expect.arrayContaining([expect.objectContaining({ id_notificacion: ajeno.id_notificacion, href: null })])));
    await api().post('/api/notificaciones/' + ajeno.id_notificacion + '/leida').set('x-cuenta-prueba','editor').expect(404);
    await api().post('/api/notificaciones/' + propio.id_notificacion + '/leida').set('x-cuenta-prueba','editor').expect(201);
    await api().post('/api/notificaciones/marcar-todas').set('x-cuenta-prueba','editor').expect(201);
    await api().get('/api/notificaciones/contador').set('x-cuenta-prueba','editor').expect(200).expect({ no_leidas: 0 });
    expect(await prisma.notificacion.findUnique({ where: { id_notificacion: ajeno.id_notificacion } })).toMatchObject({ leida_en: null });
  });

  it('aplica al enlace del aviso la misma autorización del detalle de supervisión', async () => {
    const n = await crear();
    await devolver(n).expect(200);
    const avisos = await Promise.all([admin, supervisor, segundo].map(id_usuario_destinatario =>
      prisma.notificacion.create({ data: { id_usuario_destinatario, id_noticia: n.id_noticia, tipo: 'solicitud_editorial_resuelta', mensaje: 'Aviso de prueba' } })
    ));
    for (const [i, rol] of ['superadmin', 'supervisor', 'segundo'].entries()) {
      const detalle = await api().get(base(n)).set('x-cuenta-prueba', rol);
      const lista = await api().get('/api/notificaciones').set('x-cuenta-prueba', rol).expect(200);
      const aviso = lista.body.elementos.find(a => a.id_notificacion === avisos[i].id_notificacion);
      expect(detalle.status).toBe(i === 1 ? 200 : 404);
      expect(aviso.href).toBe(i === 1 ? '#revision/' + n.id_noticia : null);
    }
  });

  it('devuelve con observaciones, corrige, reenvía y aprueba conservando las copias', async () => {
    const n = await crear();
    const d = leer(await devolver(n).expect(200));
    expect(d.versiones[0].estado_trabajo).toBe('devuelta');
    const consultaEditor = leer(
      await api()
        .get('/api/noticias/' + n.id_noticia)
        .set('x-cuenta-prueba', 'editor')
        .expect(200),
    );
    expect(consultaEditor.versiones[0]).toMatchObject({
      revisiones: [
        {
          decision: 'devuelta',
          observaciones: 'Aclarar el origen de la información.',
          supervisor: { nombre_usuario: 'Prueba día 15 1' },
        },
      ],
    });
    expect(d.revision.observaciones).toBe(
      'Aclarar el origen de la información.',
    );
    expect(d.revision.contenido_evaluado.titulo).toBe('Tema supervisor día 15');
    expect(d.estado_publicacion).toBe('sin_publicar');
    await guardar(n, { titulo: 'Título corregido' }).expect(200);
    await enviar(n).expect(200);
    const a = leer(await aprobar(n).expect(200));
    expect(a.estado_publicacion).toBe('publicada');
    expect(a.id_version_publica).toBe(version(n));
    expect(a.versiones[0].estado_trabajo).toBe('cerrada');
    expect(a.revision.contenido_evaluado.titulo).toBe('Título corregido');
    const antigua = await prisma.revisionEditorial.findUniqueOrThrow({
      where: { id_revision_editorial: d.revision.id_revision_editorial },
    });
    expect(antigua.contenido_evaluado).toMatchObject({
      titulo: 'Tema supervisor día 15',
    });
    await guardar(n, { titulo: 'No permitido' }).expect(409);
    await aprobar(n).expect(409);
    await devolver(n).expect(409);
    const historial = leer(
      await api()
        .get('/api/noticias/' + n.id_noticia + '/historial')
        .set('x-cuenta-prueba', 'editor')
        .expect(200),
    );
    expect(historial.elementos.map((e) => e.accion)).toEqual(
      expect.arrayContaining([
        'noticia_devuelta',
        'borrador_reenviado',
        'noticia_aprobada',
        'noticia_publicada',
      ]),
    );
    expect(
      historial.elementos.find((e) => e.accion === 'noticia_devuelta')?.motivo,
    ).toBe('Aclarar el origen de la información.');
  });
  it.each([undefined, null, '', '   ', 123])(
    'rechaza observaciones vacías o inválidas: %s',
    async (observaciones) => {
      const n = await crear();
      await devolver(n, { observaciones }).expect(400);
    },
  );
  it.each(['editor'])(
    'rechaza consultas y decisiones del rol %s',
    async (token) => {
      const n = await crear();
      await api()
        .get('/api/supervision/noticias')
        .set('x-cuenta-prueba', token)
        .expect(403);
      await api().get(base(n)).set('x-cuenta-prueba', token).expect(403);
      await api()
        .get(base(n) + '/historial')
        .set('x-cuenta-prueba', token)
        .expect(403);
      await aprobar(n, {}, token).expect(403);
      await devolver(n, {}, token).expect(403);
    },
  );
  it('exige sesión en todas las rutas', async () => {
    const n = await crear();
    for (const ruta of [
      '/api/supervision/noticias',
      base(n),
      base(n) + '/historial',
    ])
      await api().get(ruta).expect(401);
    for (const accion of ['aprobar', 'devolver'])
      await api()
        .post(base(n) + '/' + accion)
        .send({})
        .expect(401);
  });
  it('mantiene los totales completos al buscar y excluye la papelera', async () => {
    const resumen = async (filtro = '') => {
      const r = await api()
        .get('/api/supervision/noticias?limite=1' + filtro)
        .set('x-cuenta-prueba', 'supervisor')
        .expect(200);
      return (r.body as { resumen: Record<string, number> }).resumen;
    };
    const antes = await resumen();
    const n = await crear();
    await crear(false);
    const completo = await resumen();
    expect(completo.pendientes).toBe(antes.pendientes + 1);
    expect(
      await resumen(
        '&buscar=sin-coincidencias-resumen&estado_trabajo=devuelta',
      ),
    ).toEqual(completo);
    await prisma.noticia.update({
      where: { id_noticia: n.id_noticia },
      data: { enviada_papelera_en: new Date() },
    });
    expect((await resumen()).pendientes).toBe(antes.pendientes);
  });
  it('consulta pendientes de cualquier editor, filtra, pagina y oculta borradores nunca enviados', async () => {
    const n = await crear();
    const borrador = await crear(false);
    const consulta = '/api/supervision/noticias?id_usuario_editor=' + editor;
    const lista = leer(
      await api()
        .get(consulta + '&buscar=SUPERVISOR&limite=1')
        .set('x-cuenta-prueba', 'supervisor')
        .expect(200),
    );
    expect(lista.total).toBe(1);
    expect(lista.elementos[0].id_noticia).toBe(n.id_noticia);
    await api()
      .get(base(borrador))
      .set('x-cuenta-prueba', 'supervisor')
      .expect(404);
    await devolver(n).expect(200);
    expect(
      leer(
        await api()
          .get(consulta)
          .set('x-cuenta-prueba', 'supervisor')
          .expect(200),
      ).total,
    ).toBe(0);
    expect(
      leer(
        await api()
          .get(consulta + '&estado_trabajo=devuelta&id_seccion=' + seccion)
          .set('x-cuenta-prueba', 'supervisor')
          .expect(200),
      ).total,
    ).toBe(1);
    const detalle = leer(
      await api().get(base(n)).set('x-cuenta-prueba', 'supervisor').expect(200),
    );
    expect(detalle.revisiones[0].decision).toBe('devuelta');
    const historia = leer(
      await api()
        .get(base(n) + '/historial?limite=1&pagina=2')
        .set('x-cuenta-prueba', 'supervisor')
        .expect(200),
    );
    expect(historia.elementos).toHaveLength(1);
    await prisma.noticia.update({
      where: { id_noticia: n.id_noticia },
      data: { enviada_papelera_en: new Date() },
    });
    await api().get(base(n)).set('x-cuenta-prueba', 'supervisor').expect(404);
    await api()
      .get(base(n) + '/historial')
      .set('x-cuenta-prueba', 'supervisor')
      .expect(404);
  });
  it.each([
    'pagina=0',
    'limite=101',
    'estado_trabajo=aprobada',
    'id_seccion=mal',
    'id_usuario_editor=mal',
    'estado_publicacion=mal',
    'buscar=  ',
  ])('valida el filtro %s', async (q) => {
    await api()
      .get('/api/supervision/noticias?' + q)
      .set('x-cuenta-prueba', 'supervisor')
      .expect(400);
  });
  it('trata comodines de búsqueda como texto literal', async () => {
    await crear();
    const lista = leer(
      await api()
        .get(
          '/api/supervision/noticias?id_usuario_editor=' +
            editor +
            '&buscar=%25',
        )
        .set('x-cuenta-prueba', 'supervisor')
        .expect(200),
    );
    expect(lista.total).toBe(0);
  });
  it.each([
    { modalidad_autorizada: null },
    { modalidad_autorizada: 'otra' },
    { publicacion_autorizada_en: '2030-01-01T10:00' },
    { destacar: 'true' },
    { posicion_destacado: 0 },
    { posicion_destacado: 6 },
    { id_version_noticia: 'mal' },
    { titulo: 'El supervisor no edita' },
  ])('valida el cuerpo de aprobación %j', async (datos) => {
    const n = await crear();
    await aprobar(n, datos).expect(400);
  });
  it('no resuelve una versión diferente ni un tema fuera de Papelera', async () => {
    const n = await crear();
    await aprobar(n, { id_version_noticia: randomUUID() }).expect(409);
    await devolver(n, { id_version_noticia: randomUUID() }).expect(409);
    await prisma.noticia.update({
      where: { id_noticia: n.id_noticia },
      data: { enviada_papelera_en: new Date() },
    });
    await aprobar(n).expect(404);
    await devolver(n).expect(404);
  });
  it('vuelve a comprobar el rol y el bloqueo de la cuenta al decidir', async () => {
    const n = await crear();
    await prisma.usuario.update({
      where: { id_usuario: supervisor },
      data: { activo: false },
    });
    await aprobar(n).expect(403);
    await devolver(n).expect(403);
  });
  it('autoriza un horario futuro y conserva la copia cerrada sin publicarla', async () => {
    const fecha = futuro(),
      retiro = futuro(120);
    const n = await crear(true, {
      modalidad_propuesta: 'programada',
      publicacion_propuesta_en: fecha,
      retiro_propuesto_en: retiro,
    });
    const a = leer(
      await aprobar(n, {
        modalidad_autorizada: 'programada',
        destacar: true,
        posicion_destacado: 1,
      }).expect(200),
    );
    expect(a.estado_publicacion).toBe('programada');
    expect(a.id_version_publica).toBeNull();
    expect(a.versiones[0].estado_trabajo).toBe('cerrada');
    const horario = await prisma.programacionPublicacion.findFirstOrThrow({
      where: { id_noticia: n.id_noticia },
    });
    expect(horario.publicacion_autorizada_en.toISOString()).toBe(fecha);
    expect(horario.retiro_autorizado_en?.toISOString()).toBe(retiro);
    expect(horario.id_revision_editorial).toBe(
      a.revision.id_revision_editorial,
    );
    expect(horario.estado).toBe('pendiente');
    expect(
      await prisma.noticiaDestacada.count({
        where: { id_noticia: n.id_noticia },
      }),
    ).toBe(0);
    expect(a.revision.contenido_evaluado).toMatchObject({
      autorizacion: { destacar: true, posicion_destacado: 1 },
    });
  });
  it('exige resolver explícitamente el horario vencido y admite publicar al aprobar', async () => {
    const n = await crear(true, {
      modalidad_propuesta: 'programada',
      publicacion_propuesta_en: futuro(),
    });
    await prisma.versionNoticia.update({
      where: { id_version_noticia: version(n) },
      data: { publicacion_propuesta_en: new Date(Date.now() - 60000) },
    });
    await aprobar(n, { modalidad_autorizada: 'programada' }).expect(400);
    await aprobar(n, { modalidad_autorizada: 'inmediata' }).expect(200);
  });
  it('permite confirmar una fecha futura distinta conservando la propuesta', async () => {
    const n = await crear();
    const fecha = futuro(90);
    const a = leer(
      await aprobar(n, {
        modalidad_autorizada: 'programada',
        publicacion_autorizada_en: fecha,
      }).expect(200),
    );
    expect(a.revision.publicacion_autorizada_en).toBe(fecha);
    expect(a.revision.contenido_evaluado).toMatchObject({
      modalidad_propuesta: 'inmediata',
    });
  });
  it.each([
    { modalidad_autorizada: 'programada', publicacion_autorizada_en: null },
    {
      modalidad_autorizada: 'programada',
      publicacion_autorizada_en: '2020-01-01T10:00:00Z',
    },
    { publicacion_autorizada_en: '2030-01-01T10:00:00Z' },
    { retiro_autorizado_en: '2020-01-01T10:00:00Z' },
    { destacar: true },
    { destacar: false, posicion_destacado: 1 },
  ])('rechaza autorización incoherente %j', async (datos) => {
    const n = await crear();
    await aprobar(n, datos).expect(400);
    expect(
      await prisma.revisionEditorial.count({
        where: { id_version_noticia: version(n) },
      }),
    ).toBe(0);
  });
  it('rechaza retiro anterior a la publicación y permite eliminar el retiro propuesto', async () => {
    const n = await crear(true, { retiro_propuesto_en: futuro(120) });
    await aprobar(n, {
      modalidad_autorizada: 'programada',
      publicacion_autorizada_en: futuro(180),
    }).expect(400);
    const a = leer(
      await aprobar(n, { retiro_autorizado_en: null }).expect(200),
    );
    expect(a.revision.retiro_autorizado_en).toBeNull();
  });
  it('confirma destacado y convierte horario con zona explícita a UTC', async () => {
    const n = await crear();
    await aprobar(n, {
      destacar: true,
      posicion_destacado: 1,
      retiro_autorizado_en: '2030-01-02T10:00:00-05:00',
    }).expect(200);
    const d = await prisma.noticiaDestacada.findFirstOrThrow({
      where: { id_noticia: n.id_noticia, activo: true },
    });
    expect(d.posicion).toBe(1);
    expect(d.id_usuario_supervisor).toBe(supervisor);
    const actual = await prisma.noticia.findUniqueOrThrow({
      where: { id_noticia: n.id_noticia },
    });
    expect(actual.retiro_programado_en?.toISOString()).toBe(
      '2030-01-02T15:00:00.000Z',
    );
  });
  it('rechaza posiciones ocupadas sin aprobar parcialmente', async () => {
    const n = await crear(),
      otro = await crear();
    await aprobar(n, { destacar: true, posicion_destacado: 1 }).expect(200);
    await aprobar(otro, { destacar: true, posicion_destacado: 1 }).expect(409);
    expect(
      await prisma.revisionEditorial.count({
        where: { id_version_noticia: version(otro) },
      }),
    ).toBe(0);
  });
  it('serializa decisiones de dos supervisores sobre la misma versión', async () => {
    const n = await crear();
    const r = await Promise.all([aprobar(n), devolver(n, {}, 'segundo')]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 404]);
    expect(
      await prisma.revisionEditorial.count({
        where: { id_version_noticia: version(n) },
      }),
    ).toBe(1);
  });
  it('serializa dos aprobaciones de distintas noticias para la misma posición', async () => {
    const n = await crear(),
      otro = await crear();
    const r = await Promise.all([
      aprobar(n, { destacar: true, posicion_destacado: 1 }),
      aprobar(otro, { destacar: true, posicion_destacado: 1 }, 'segundo'),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 404]);
  });
  it('revalida el contenido y permite devolverlo aunque su categoría se haya desactivado', async () => {
    const n = await crear();
    await prisma.categoria.update({
      where: { id_categoria: categoria },
      data: { activo: false },
    });
    await aprobar(n).expect(400);
    await devolver(n).expect(200);
  });
  it('detecta un cambio mientras verifica proveedores', async () => {
    const n = await crear();
    const validar = noticias.validarVersion.bind(
      noticias,
    ) as NoticiasService['validarVersion'];
    jest
      .spyOn(noticias, 'validarVersion')
      .mockImplementationOnce(async (...args) => {
        const r = await validar(...args);
        await prisma.versionNoticia.update({
          where: { id_version_noticia: version(n) },
          data: { titulo: 'Cambio concurrente' },
        });
        return r;
      });
    await aprobar(n).expect(409);
  });
  it('revalida catálogos dentro de la transacción', async () => {
    const n = await crear();
    const validar = noticias.validarVersion.bind(
      noticias,
    ) as NoticiasService['validarVersion'];
    jest
      .spyOn(noticias, 'validarVersion')
      .mockImplementationOnce(async (...args) => {
        const r = await validar(...args);
        await prisma.categoria.update({
          where: { id_categoria: categoria },
          data: { activo: false },
        });
        return r;
      });
    await aprobar(n).expect(400);
  });
  it.each(['aprobar', 'devolver'])(
    'revierte todos los cambios si falla el historial al %s',
    async (accion) => {
      const n = await crear();
      const transaccion = prisma.$transaction.bind(
        prisma,
      ) as typeof prisma.$transaction;
      jest
        .spyOn(prisma, '$transaction')
        .mockImplementationOnce(
          (operacion: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
            transaccion(async (tx) => {
              const evento = jest
                .spyOn(tx.eventoHistorial, 'create')
                .mockRejectedValueOnce(new Error('Fallo de auditoría'));
              try {
                return await operacion(tx);
              } finally {
                evento.mockRestore();
              }
            }),
        );
      if (accion === 'aprobar')
        await aprobar(n, { destacar: true, posicion_destacado: 1 }).expect(500);
      else await devolver(n).expect(500);
      const actual = await prisma.noticia.findUniqueOrThrow({
        where: { id_noticia: n.id_noticia },
        include: { versiones: true },
      });
      expect(actual.estado_publicacion).toBe('sin_publicar');
      expect(actual.id_version_publica).toBeNull();
      expect(actual.versiones[0].estado_trabajo).toBe('pendiente_aprobacion');
      expect(
        await prisma.revisionEditorial.count({
          where: { id_version_noticia: version(n) },
        }),
      ).toBe(0);
      expect(
        await prisma.noticiaDestacada.count({
          where: { id_noticia: n.id_noticia },
        }),
      ).toBe(0);
    },
  );
  it('conserva la versión pública durante una devolución y hasta publicar la corrección', async () => {
    const n = await crear();
    const inicial = leer(await aprobar(n).expect(200));
    // La autorización para abrir correcciones corresponde al flujo de solicitudes posterior.
    const nueva = await prisma.versionNoticia.create({
      data: {
        id_noticia: n.id_noticia,
        numero: 2,
        titulo: 'Corrección',
        resumen_breve: 'Resumen corregido',
        cuerpo_html: '<p>Contenido corregido.</p>',
        formato: 'nota',
        id_seccion: seccion,
        id_categoria: categoria,
        modalidad_propuesta: 'inmediata',
        estado_trabajo: 'pendiente_aprobacion',
        enviada_en: new Date(),
        autores: {
          create: {
            id_firma_editorial: firma,
            nombre_publico_autor: 'Firma día 15',
            posicion: 1,
          },
        },
      },
    });
    const correccion = {
      ...n,
      versiones: [
        { ...n.versiones[0], id_version_noticia: nueva.id_version_noticia },
      ],
    };
    const d = leer(await devolver(correccion).expect(200));
    expect(d.id_version_publica).toBe(version(n));
    expect(d.estado_publicacion).toBe('publicada');
    await guardar(correccion, { titulo: 'Corrección definitiva' }).expect(200);
    await enviar(correccion).expect(200);
    const a = leer(await aprobar(correccion).expect(200));
    expect(a.id_version_publica).toBe(nueva.id_version_noticia);
    expect(a.publicada_en).toBe(inicial.publicada_en);
    expect(
      (
        await prisma.versionNoticia.findUniqueOrThrow({
          where: { id_version_noticia: version(n) },
        })
      ).titulo,
    ).toBe('Tema supervisor día 15');
  });
  it('programa una corrección sin sustituir todavía la versión pública ni sus destacados', async () => {
    const n = await crear();
    await aprobar(n, { destacar: true, posicion_destacado: 1 }).expect(200);
    const nueva = await prisma.versionNoticia.create({
      data: {
        id_noticia: n.id_noticia,
        numero: 2,
        titulo: 'Corrección programada',
        resumen_breve: 'Resumen',
        cuerpo_html: '<p>Corrección.</p>',
        formato: 'nota',
        id_seccion: seccion,
        id_categoria: categoria,
        modalidad_propuesta: 'programada',
        publicacion_propuesta_en: new Date(futuro()),
        estado_trabajo: 'pendiente_aprobacion',
        enviada_en: new Date(),
        autores: {
          create: {
            id_firma_editorial: firma,
            nombre_publico_autor: 'Firma',
            posicion: 1,
          },
        },
      },
    });
    const a = leer(
      await aprobar(
        {
          ...n,
          versiones: [
            { ...n.versiones[0], id_version_noticia: nueva.id_version_noticia },
          ],
        },
        { modalidad_autorizada: 'programada', destacar: false },
      ).expect(200),
    );
    expect(a.estado_publicacion).toBe('publicada');
    expect(a.id_version_publica).toBe(version(n));
    expect(
      await prisma.noticiaDestacada.count({
        where: { id_noticia: n.id_noticia, activo: true },
      }),
    ).toBe(1);
  });
});
