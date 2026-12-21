import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PublicacionesModule } from '../src/publicaciones/publicaciones.module';
import { PublicacionesService } from '../src/publicaciones/publicaciones.service';
import { PublicoModule } from '../src/publico/publico.module';
import { SupervisionModule } from '../src/supervision/supervision.module';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';

const conPostgres =
  process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;
conPostgres('Día 17: publicación, caducidad y retiro', () => {
  let app: INestApplication<App>,
    prisma: PrismaService,
    servicio: PublicacionesService;
  const editor = randomUUID(),
    supervisor = randomUUID(),
    otroSupervisor = randomUUID(),
    admin = randomUUID();
  const ahora = () => new Date();
  const hace = (minutos: number) => new Date(Date.now() - minutos * 60000);
  const api = () => request(app.getHttpServer());
  const consultarCuenta = jest.fn((_i: string, _s: string, token: string) => ({
    id_usuario:
      token === 'supervisor'
        ? supervisor
        : token === 'supervisor-ajeno'
          ? otroSupervisor
          : token === 'superadmin'
            ? admin
            : editor,
    nombre: 'Prueba día 17',
    rol: token === 'supervisor-ajeno' ? 'supervisor' : token,
  }));
  async function crear(
    opciones: { futura?: boolean; vencida?: boolean; destacar?: boolean } = {},
  ) {
    const n = await prisma.noticia.create({
      data: {
        id_usuario_editor: editor,
        slug: 'dia17-' + randomUUID(),
        estado_publicacion: 'programada',
        versiones: {
          create: {
            numero: 1,
            titulo: 'Publicación de prueba',
            cuerpo_html: '<p>Contenido aprobado</p>',
            formato: 'nota',
            estado_trabajo: 'cerrada',
            enviada_en: hace(10),
          },
        },
      },
      include: { versiones: true },
    });
    const fecha = opciones.futura ? hace(-60) : hace(2);
    const retiro = opciones.vencida ? hace(1) : null;
    const revision = await prisma.revisionEditorial.create({
      data: {
        id_version_noticia: n.versiones[0].id_version_noticia,
        id_usuario_supervisor: supervisor,
        decision: 'aprobada',
        modalidad_autorizada: 'programada',
        decidida_en: hace(5),
        publicacion_autorizada_en: fecha,
        retiro_autorizado_en: retiro,
        contenido_evaluado: {
          autorizacion: {
            destacar: !!opciones.destacar,
            posicion_destacado: opciones.destacar ? 1 : null,
          },
        },
      },
    });
    const p = await prisma.programacionPublicacion.create({
      data: {
        id_noticia: n.id_noticia,
        id_version_noticia: n.versiones[0].id_version_noticia,
        id_revision_editorial: revision.id_revision_editorial,
        id_usuario_supervisor: supervisor,
        publicacion_autorizada_en: fecha,
        retiro_autorizado_en: retiro,
      },
    });
    return { n, p };
  }
  type Tema = Awaited<ReturnType<typeof crear>>;
  const fila = (t: Tema) =>
    prisma.noticia.findUniqueOrThrow({ where: { id_noticia: t.n.id_noticia } });
  const eventos = (t: Tema, accion: string) =>
    prisma.eventoHistorial.count({
      where: { id_noticia: t.n.id_noticia, accion },
    });
  const retirar = (t: Tema, rol = 'supervisor', datos: object = {}) =>
    api()
      .post('/api/supervision/noticias/' + t.n.id_noticia + '/despublicar')
      .set('x-cuenta-prueba', rol)
      .send({
        id_version_publica: t.n.versiones[0].id_version_noticia,
        motivo: 'Retiro editorial justificado.',
        ...datos,
      });
  async function limpiar() {
    const propias = { id_usuario_editor: editor };
    await prisma.noticia.updateMany({
      where: propias,
      data: { id_version_publica: null },
    });
    await prisma.eventoHistorial.deleteMany({ where: { noticia: propias } });
    await prisma.notificacion.deleteMany({ where: { noticia: propias } });
    await prisma.solicitudEditorial.deleteMany({ where: { noticia: propias } });
    await prisma.versionAutor.deleteMany({
      where: { version: { noticia: propias } },
    });
    await prisma.firmaEditorial.deleteMany({
      where: { nombre_publico_firma: 'Firma de prueba ' + editor },
    });
    await prisma.noticiaDestacada.deleteMany({ where: { noticia: propias } });
    await prisma.programacionPublicacion.deleteMany({
      where: { noticia: propias },
    });
    await prisma.revisionEditorial.deleteMany({
      where: { version: { noticia: propias } },
    });
    await prisma.versionNoticia.deleteMany({ where: { noticia: propias } });
    await prisma.noticia.deleteMany({ where: propias });
  }
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [PublicacionesModule, PublicoModule, SupervisionModule],
    })
      .overrideProvider(AccesoService)
      .useValue({ consultarCuenta })
      .compile();
    prisma = modulo.get(PrismaService);
    servicio = modulo.get(PublicacionesService);
    for (const [id, codigo] of [
      [editor, 'editor'],
      [supervisor, 'supervisor'],
      [otroSupervisor, 'supervisor'],
      [admin, 'superadmin'],
    ]) {
      const rol = await prisma.rol.findUniqueOrThrow({ where: { codigo } });
      await prisma.usuario.create({
        data: {
          id_usuario: id,
          id_rol: rol.id_rol,
          nombre_usuario: 'Prueba ' + id,
          activo: true,
        },
      });
    }
    await prisma.usuario.update({
      where: { id_usuario: editor },
      data: { id_supervisor: supervisor },
    });
    app = modulo.createNestApplication();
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
  });
  afterAll(async () => {
    try {
      await limpiar();
      await prisma.usuario.deleteMany({
        where: {
          id_usuario: { in: [editor, supervisor, otroSupervisor, admin] },
        },
      });
    } finally {
      await app?.close();
    }
  });

  it('publica la versión autorizada y la entrega por HTTP público', async () => {
    const t = await crear();
    const r = await servicio.ejecutarCiclo();
    expect(r.publicadas).toBe(1);
    await api()
      .get('/api/publico/noticias/' + t.n.slug)
      .expect(200)
      .expect(({ body }: { body: { titulo: string } }) =>
        expect(body.titulo).toBe('Publicación de prueba'),
      );
    expect(await eventos(t, 'noticia_publicada')).toBe(1);
    await api()
      .get('/api/supervision/noticias/' + t.n.id_noticia)
      .set('x-cuenta-prueba', 'supervisor')
      .expect(200)
      .expect(
        ({
          body,
        }: {
          body: {
            programaciones: { estado: string; ejecutada_en: string | null }[];
          };
        }) => {
          expect(body.programaciones[0].estado).toBe('ejecutada');
          expect(body.programaciones[0].ejecutada_en).not.toBeNull();
        },
      );
  });
  it('no adelanta horarios futuros', async () => {
    const t = await crear({ futura: true });
    expect((await servicio.ejecutarCiclo()).publicadas).toBe(0);
    await api()
      .get('/api/publico/noticias/' + t.n.slug)
      .expect(404);
  });
  it('no duplica eventos tras repetir ni reiniciar el ejecutor', async () => {
    const t = await crear();
    await servicio.ejecutarCiclo();
    await new PublicacionesService(prisma).ejecutarCiclo();
    expect(await eventos(t, 'noticia_publicada')).toBe(1);
  });
  it('dos instancias concurrentes publican una sola vez', async () => {
    const t = await crear();
    await Promise.all([
      servicio.ejecutarCiclo(),
      new PublicacionesService(prisma).ejecutarCiclo(),
    ]);
    expect(await eventos(t, 'noticia_publicada')).toBe(1);
  });
  it('recupera programaciones vencidas durante una caída sin publicar contenido caducado', async () => {
    const t = await crear({ vencida: true });
    expect((await servicio.ejecutarCiclo()).expiradas).toBe(1);
    expect((await fila(t)).estado_publicacion).toBe('expirada');
    expect(await eventos(t, 'noticia_publicada')).toBe(0);
    await api()
      .get('/api/publico/noticias/' + t.n.slug)
      .expect(404);
  });
  it('rechaza una autorización revocada', async () => {
    const t = await crear();
    await prisma.revisionEditorial.update({
      where: { id_revision_editorial: t.p.id_revision_editorial },
      data: { decision: 'devuelta', observaciones: 'Revisar' },
    });
    expect((await servicio.ejecutarCiclo()).canceladas).toBe(1);
    expect((await fila(t)).id_version_publica).toBeNull();
  });
  it('no publica noticias enviadas a papelera', async () => {
    const t = await crear();
    await prisma.noticia.update({
      where: { id_noticia: t.n.id_noticia },
      data: { enviada_papelera_en: ahora() },
    });
    expect((await servicio.ejecutarCiclo()).canceladas).toBe(1);
  });
  it('caduca en la fecha exacta, conserva contenido y libera el destacado', async () => {
    const t = await crear({ destacar: true });
    await servicio.ejecutarCiclo();
    const corte = ahora();
    await prisma.noticia.update({
      where: { id_noticia: t.n.id_noticia },
      data: { retiro_programado_en: corte },
    });
    expect(
      (await servicio.retirarVencidas(new Date(corte.getTime() - 1))).retiradas,
    ).toBe(0);
    expect((await servicio.retirarVencidas(corte)).retiradas).toBe(1);
    const n = await fila(t);
    expect(n.estado_publicacion).toBe('expirada');
    expect(n.id_version_publica).toBe(t.n.versiones[0].id_version_noticia);
    expect(
      await prisma.noticiaDestacada.count({
        where: { id_noticia: n.id_noticia, activo: true },
      }),
    ).toBe(0);
    await api()
      .get('/api/publico/noticias/' + n.slug)
      .expect(404);
  });
  it('la API oculta contenido vencido antes de registrar su caducidad', async () => {
    const t = await crear();
    await servicio.ejecutarCiclo();
    await prisma.noticia.update({
      where: { id_noticia: t.n.id_noticia },
      data: { retiro_programado_en: hace(1) },
    });
    await api()
      .get('/api/publico/noticias/' + t.n.slug)
      .expect(404);
    expect((await fila(t)).estado_publicacion).toBe('publicada');
  });
  it('no duplica retiros automáticos entre instancias', async () => {
    const t = await crear();
    await servicio.ejecutarCiclo();
    await prisma.noticia.update({
      where: { id_noticia: t.n.id_noticia },
      data: { retiro_programado_en: hace(1) },
    });
    await Promise.all([
      servicio.retirarVencidas(),
      new PublicacionesService(prisma).retirarVencidas(),
    ]);
    await servicio.retirarVencidas();
    expect(await eventos(t, 'noticia_expirada')).toBe(1);
  });
  it('Supervisor retira con motivo; repetir no duplica el historial', async () => {
    const t = await crear();
    await servicio.ejecutarCiclo();
    await retirar(t).expect(200);
    await retirar(t).expect(200);
    expect((await fila(t)).estado_publicacion).toBe('despublicada');
    expect(await eventos(t, 'noticia_despublicada')).toBe(1);
    const e = await prisma.eventoHistorial.findFirstOrThrow({
      where: { id_noticia: t.n.id_noticia, accion: 'noticia_despublicada' },
    });
    expect(e.motivo).toBe('Retiro editorial justificado.');
    expect(e.id_usuario_actor).toBe(supervisor);
    await api()
      .get('/api/publico/noticias/' + t.n.slug)
      .expect(404);
    const historial = await api()
      .get('/api/supervision/noticias/' + t.n.id_noticia + '/historial')
      .set('x-cuenta-prueba', 'supervisor')
      .expect(200);
    expect(JSON.stringify(historial.body)).toContain('noticia_despublicada');
  });
  it.each(['editor'])('%s no puede retirar noticias', async (rol) => {
    const t = await crear();
    await servicio.ejecutarCiclo();
    await retirar(t, rol).expect(403);
    expect((await fila(t)).estado_publicacion).toBe('publicada');
  });
  it('Superadmin global autorizado puede retirar una noticia de otro equipo', async () => {
    const t = await crear();
    await servicio.ejecutarCiclo();
    await retirar(t, 'supervisor-ajeno').expect(404);
    await retirar(t, 'superadmin').expect(200);
    expect((await fila(t)).estado_publicacion).toBe('despublicada');
  });

  it('exige sesión para retirar', async () => {
    await api()
      .post('/api/supervision/noticias/' + randomUUID() + '/despublicar')
      .send({})
      .expect(401);
  });
  it('exige motivo y la versión pública que revisó el Supervisor', async () => {
    const t = await crear();
    await servicio.ejecutarCiclo();
    await retirar(t, 'supervisor', { motivo: '   ' }).expect(400);
    await retirar(t, 'supervisor', { id_version_publica: randomUUID() }).expect(
      409,
    );
    expect((await fila(t)).estado_publicacion).toBe('publicada');
  });
  it('no retira borradores ni publicaciones que ya caducaron', async () => {
    const t = await crear();
    await retirar(t).expect(409);
    await servicio.ejecutarCiclo();
    await prisma.noticia.update({
      where: { id_noticia: t.n.id_noticia },
      data: { retiro_programado_en: hace(1) },
    });
    await retirar(t).expect(409);
  });
  it('cancela correcciones programadas al retirar y no republica automáticamente', async () => {
    const t = await crear();
    await servicio.ejecutarCiclo();
    const v = await prisma.versionNoticia.create({
      data: {
        id_noticia: t.n.id_noticia,
        numero: 2,
        titulo: 'Corrección',
        estado_trabajo: 'cerrada',
      },
    });
    const revision = await prisma.revisionEditorial.create({
      data: {
        id_version_noticia: v.id_version_noticia,
        id_usuario_supervisor: supervisor,
        decision: 'aprobada',
        modalidad_autorizada: 'programada',
        decidida_en: hace(3),
        publicacion_autorizada_en: hace(1),
        contenido_evaluado: { autorizacion: { destacar: false } },
      },
    });
    const p = await prisma.programacionPublicacion.create({
      data: {
        id_noticia: t.n.id_noticia,
        id_version_noticia: v.id_version_noticia,
        id_revision_editorial: revision.id_revision_editorial,
        id_usuario_supervisor: supervisor,
        publicacion_autorizada_en: hace(1),
      },
    });
    await retirar(t).expect(200);
    await servicio.ejecutarCiclo();
    expect(
      (
        await prisma.programacionPublicacion.findUniqueOrThrow({
          where: { id_programacion_publicacion: p.id_programacion_publicacion },
        })
      ).estado,
    ).toBe('cancelada');
    expect((await fila(t)).estado_publicacion).toBe('despublicada');
    expect((await fila(t)).enviada_papelera_en).toBeNull();
  });
  it('un fallo de historial revierte la caducidad y permite reintentar', async () => {
    const t = await crear();
    await servicio.ejecutarCiclo();
    await prisma.noticia.update({
      where: { id_noticia: t.n.id_noticia },
      data: { retiro_programado_en: hace(1) },
    });
    const conFallo = prisma.$extends({
      query: {
        eventoHistorial: {
          create() {
            throw new Error('Fallo simulado al guardar el historial');
          },
        },
      },
    });
    // La extensión también se aplica al cliente de la transacción real.
    const ejecutor = new PublicacionesService(
      conFallo as unknown as PrismaService,
    );
    expect((await ejecutor.retirarVencidas()).errores).toBe(1);
    expect((await fila(t)).estado_publicacion).toBe('publicada');
    jest.restoreAllMocks();
    expect((await servicio.retirarVencidas()).retiradas).toBe(1);
  });
  it('rechaza fechas inválidas sin alterar datos', async () => {
    await expect(servicio.ejecutarCiclo(new Date('inválida'))).rejects.toThrow(
      'fecha',
    );
  });

  it('un fallo al auditar la publicación revierte el cambio y se recupera después', async () => {
    const t = await crear();
    const conFallo = prisma.$extends({
      query: {
        eventoHistorial: {
          create() {
            throw new Error('Fallo simulado al guardar el historial');
          },
        },
      },
    });
    expect(
      (
        await new PublicacionesService(
          conFallo as unknown as PrismaService,
        ).ejecutarPendientes()
      ).errores,
    ).toBe(1);
    expect((await fila(t)).id_version_publica).toBeNull();
    expect(
      (
        await prisma.programacionPublicacion.findUniqueOrThrow({
          where: {
            id_programacion_publicacion: t.p.id_programacion_publicacion,
          },
        })
      ).estado,
    ).toBe('pendiente');
    expect((await servicio.ejecutarPendientes()).publicadas).toBe(1);
  });

  it('un destacado ocupado no bloquea los lotes siguientes', async () => {
    await crear({ destacar: true });
    await servicio.ejecutarCiclo();
    const ocupada = await crear({ destacar: true });
    for (let i = 0; i < 51; i++) await crear();
    const r = await servicio.ejecutarCiclo();
    expect(r.errores).toBe(0);
    expect(r.publicadas).toBe(52);
    expect((await fila(ocupada)).id_version_publica).toBe(
      ocupada.n.versiones[0].id_version_noticia,
    );
    expect(await eventos(ocupada, 'destacado_programado_omitido')).toBe(1);
    expect(
      await prisma.noticiaDestacada.count({
        where: { id_noticia: ocupada.n.id_noticia, activo: true },
      }),
    ).toBe(0);
    expect(
      await prisma.notificacion.count({
        where: {
          id_noticia: ocupada.n.id_noticia,
          tipo: 'destacado_programado_omitido',
        },
      }),
    ).toBe(2);
    await servicio.ejecutarCiclo();
    expect(await eventos(ocupada, 'destacado_programado_omitido')).toBe(1);
  });

  it('la corrección programada sustituye el contenido conservando el inicio de publicación', async () => {
    const t = await crear();
    await prisma.versionNoticia.update({
      where: { id_version_noticia: t.n.versiones[0].id_version_noticia },
      data: { numero: 2 },
    });
    const original = await prisma.versionNoticia.create({
      data: {
        id_noticia: t.n.id_noticia,
        numero: 1,
        titulo: 'Anterior',
        estado_trabajo: 'cerrada',
      },
    });
    const publicada = hace(60);
    await prisma.noticia.update({
      where: { id_noticia: t.n.id_noticia },
      data: {
        estado_publicacion: 'publicada',
        publicada_en: publicada,
        id_version_publica: original.id_version_noticia,
      },
    });
    await servicio.ejecutarCiclo();
    expect((await fila(t)).publicada_en).toEqual(publicada);
    expect((await fila(t)).id_version_publica).toBe(
      t.n.versiones[0].id_version_noticia,
    );
  });
  const solicitar = (
    t: Tema,
    tipo: string,
    datos: object = {},
    rol = 'editor',
  ) =>
    api()
      .post('/api/noticias/' + t.n.id_noticia + '/solicitudes')
      .set('x-cuenta-prueba', rol)
      .send({ tipo, motivo: 'Motivo editorial de prueba', ...datos });
  const resolverSolicitud = (
    id: string,
    rol = 'supervisor',
    estado = 'aprobada',
  ) =>
    api()
      .post('/api/solicitudes-editoriales/' + id + '/resolver')
      .set('x-cuenta-prueba', rol)
      .send({ estado, resolucion: 'Decisión de supervisión' });
  async function completarNota(t: Tema) {
    const categoria = await prisma.categoria.findFirstOrThrow({
      where: { activo: true, seccion: { activo: true } },
    });
    await prisma.versionNoticia.update({
      where: { id_version_noticia: t.p.id_version_noticia },
      data: {
        resumen_breve: 'Resumen de prueba',
        id_seccion: categoria.id_seccion,
        id_categoria: categoria.id_categoria,
        autores: {
          create: {
            posicion: 1,
            nombre_publico_autor: 'Autor de prueba',
            firma: {
              create: { nombre_publico_firma: 'Firma de prueba ' + editor },
            },
          },
        },
      },
    });
  }

  it('abre la corrección por solicitud y conserva título público hasta aprobación', async () => {
    const t = await crear();
    await completarNota(t);
    await servicio.ejecutarCiclo();
    const { body } = await solicitar(t, 'modificacion').expect(201);
    expect((await fila(t)).id_version_publica).toBe(t.p.id_version_noticia);
    await resolverSolicitud(body.id_solicitud_editorial).expect(201);
    const original = await fila(t);
    const v = await prisma.versionNoticia.findFirstOrThrow({
      where: { id_noticia: t.n.id_noticia },
      orderBy: { numero: 'desc' },
    });
    expect(v.estado_trabajo).toBe('borrador');
    const ruta = '/api/noticias/' + t.n.id_noticia;
    await api()
      .patch(ruta + '/borrador')
      .set('x-cuenta-prueba', 'editor')
      .send({
        titulo: 'Corrección aprobable',
        modalidad_propuesta: 'inmediata',
      })
      .expect(200);
    await api()
      .post(ruta + '/enviar-revision')
      .set('x-cuenta-prueba', 'editor')
      .send({ id_version_noticia: v.id_version_noticia })
      .expect(200);
    const publica = '/api/publico/noticias/' + t.n.slug;
    expect((await api().get(publica).expect(200)).body.titulo).toBe(
      'Publicación de prueba',
    );
    await api()
      .post('/api/supervision/noticias/' + t.n.id_noticia + '/aprobar')
      .set('x-cuenta-prueba', 'supervisor')
      .send({
        id_version_noticia: v.id_version_noticia,
        modalidad_autorizada: 'inmediata',
      })
      .expect(200);
    expect((await api().get(publica).expect(200)).body.titulo).toBe(
      'Corrección aprobable',
    );
    expect((await fila(t)).publicada_en).toEqual(original.publicada_en);
  });

  it.each(['suspension', 'cancelacion_programacion'])(
    'aplica %s solo tras aprobar y conserva la versión revisada',
    async (tipo) => {
      const t = await crear({ futura: true });
      const { body } = await solicitar(t, tipo).expect(201);
      expect((await fila(t)).estado_publicacion).toBe('programada');
      await resolverSolicitud(body.id_solicitud_editorial).expect(201);
      expect((await fila(t)).estado_publicacion).toBe('sin_publicar');
      expect(
        await prisma.versionNoticia.count({
          where: { id_noticia: t.n.id_noticia, estado_trabajo: 'borrador' },
        }),
      ).toBe(1);
      expect(
        (
          await prisma.programacionPublicacion.findUniqueOrThrow({
            where: {
              id_programacion_publicacion: t.p.id_programacion_publicacion,
            },
          })
        ).estado,
      ).toBe(tipo === 'suspension' ? 'suspendida' : 'cancelada');
      expect((await servicio.ejecutarCiclo(hace(-120))).publicadas).toBe(0);
    },
  );

  it('mantiene el horario anterior hasta la decisión y reprograma según la fecha de Perú', async () => {
    const t = await crear({ futura: true });
    const fecha = '2030-01-02T01:30:00-05:00';
    const { body } = await solicitar(t, 'cambio_horario', {
      publicacion_propuesta_en: fecha,
    }).expect(201);
    expect(
      await prisma.programacionPublicacion.count({
        where: {
          id_programacion_publicacion: t.p.id_programacion_publicacion,
          estado: 'pendiente',
        },
      }),
    ).toBe(1);
    await resolverSolicitud(body.id_solicitud_editorial).expect(201);
    const nueva = await prisma.programacionPublicacion.findFirstOrThrow({
      where: { id_noticia: t.n.id_noticia, estado: 'pendiente' },
    });
    expect(nueva.publicacion_autorizada_en.toISOString()).toBe(
      '2030-01-02T06:30:00.000Z',
    );
    expect(
      (await servicio.ejecutarCiclo(new Date('2030-01-02T06:29:59.999Z')))
        .publicadas,
    ).toBe(0);
    expect(
      (await servicio.ejecutarCiclo(new Date('2030-01-02T06:30:00.000Z')))
        .publicadas,
    ).toBe(1);
  });

  it('protege alcance y aplica retiro y republicación solo tras la decisión autorizada', async () => {
    const t = await crear();
    await completarNota(t);
    await servicio.ejecutarCiclo();
    const publica = '/api/publico/noticias/' + t.n.slug;
    await solicitar(t, 'retiro', {}, 'supervisor').expect(403);
    const { body } = await solicitar(t, 'retiro').expect(201);
    await solicitar(t, 'retiro').expect(409);
    await resolverSolicitud(body.id_solicitud_editorial, 'editor').expect(403);
    await resolverSolicitud(
      body.id_solicitud_editorial,
      'supervisor-ajeno',
    ).expect(404);
    const bandeja = await api()
      .get('/api/solicitudes-editoriales')
      .set('x-cuenta-prueba', 'supervisor-ajeno')
      .expect(200);
    expect(bandeja.body.elementos).toEqual([]);
    await api().get(publica).expect(200);
    await resolverSolicitud(body.id_solicitud_editorial, 'superadmin').expect(
      201,
    );
    await resolverSolicitud(body.id_solicitud_editorial).expect(409);
    await api().get(publica).expect(404);
    const repub = await solicitar(t, 'republicacion').expect(201);
    await api().get(publica).expect(404);
    await resolverSolicitud(repub.body.id_solicitud_editorial).expect(201);
    await api().get(publica).expect(200);
    expect(await eventos(t, 'noticia_republicada')).toBe(1);
    expect(
      (
        await api()
          .get('/api/avisos-editoriales')
          .set('x-cuenta-prueba', 'editor')
          .expect(200)
      ).body,
    ).toHaveLength(2);
  });

  it('rechaza la solicitud sin cancelar la programación y la conserva en historial', async () => {
    const t = await crear({ futura: true });
    const { body } = await solicitar(t, 'cancelacion_programacion').expect(201);
    await resolverSolicitud(
      body.id_solicitud_editorial,
      'supervisor',
      'rechazada',
    ).expect(201);
    expect((await fila(t)).estado_publicacion).toBe('programada');
    const historial = await api()
      .get('/api/solicitudes-editoriales?estado=resueltas')
      .set('x-cuenta-prueba', 'editor')
      .expect(200);
    expect(historial.body.elementos[0].estado).toBe('rechazada');
  });
  it('republicación programada se mantiene privada hasta el horario y caduca según la nueva vigencia', async () => {
    const t = await crear();
    await completarNota(t);
    await servicio.ejecutarCiclo();
    await retirar(t).expect(200);
    const solicitud = await solicitar(t, 'republicacion', {
      publicacion_propuesta_en: hace(-20).toISOString(),
      retiro_propuesto_en: hace(-40).toISOString(),
    }).expect(201);
    const respuestas = await Promise.all([
      resolverSolicitud(solicitud.body.id_solicitud_editorial),
      resolverSolicitud(solicitud.body.id_solicitud_editorial),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await fila(t)).estado_publicacion).toBe('programada');
    await servicio.ejecutarCiclo(hace(-10));
    expect((await fila(t)).estado_publicacion).toBe('programada');
    await servicio.ejecutarCiclo(hace(-25));
    expect((await fila(t)).estado_publicacion).toBe('publicada');
    await servicio.ejecutarCiclo(hace(-45));
    expect((await fila(t)).estado_publicacion).toBe('expirada');
  });

  it('cambiar el cierre de una nota vigente preserva la publicación hasta el nuevo límite', async () => {
    const t = await crear();
    await servicio.ejecutarCiclo();
    const antes = await fila(t);
    const corte = hace(-30);
    const solicitud = await solicitar(t, 'cambio_horario', {
      retiro_propuesto_en: corte.toISOString(),
    }).expect(201);
    expect((await fila(t)).retiro_programado_en).toBeNull();
    await resolverSolicitud(solicitud.body.id_solicitud_editorial).expect(201);
    const vigente = await fila(t);
    expect(vigente.publicada_en).toEqual(antes.publicada_en);
    expect(vigente.id_version_publica).toBe(antes.id_version_publica);
    expect(vigente.retiro_programado_en).toEqual(corte);
    expect(
      (await servicio.retirarVencidas(new Date(corte.getTime() - 1))).retiradas,
    ).toBe(0);
    expect((await servicio.retirarVencidas(corte)).retiradas).toBe(1);
  });
});
