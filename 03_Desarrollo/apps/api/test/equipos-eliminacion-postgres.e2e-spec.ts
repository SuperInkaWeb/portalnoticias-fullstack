import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { Request, Response, NextFunction } from 'express';
import { SupervisionModule } from '../src/supervision/supervision.module';
import { UsuariosModule } from '../src/usuarios/usuarios.module';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';
const suite = process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;
suite('Equipos y eliminación definitiva sin contenido', () => {
  let app: INestApplication;
  let db: PrismaService;
  const ids = {
    admin: randomUUID(),
    editor: randomUUID(),
    otro: randomUUID(),
    juan: randomUUID(),
    maria: randomUUID(),
  };
  const usuarios = Object.values(ids);
  const noticias: string[] = [];
  const rol = (token: string) =>
    token === 'admin'
      ? 'superadmin'
      : ['juan', 'maria'].includes(token)
        ? 'supervisor'
        : 'editor';
  const api = () => request(app.getHttpServer());
  beforeAll(async () => {
    const m = await Test.createTestingModule({
      imports: [SupervisionModule, UsuariosModule],
    })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (_i: string, _s: string, token: keyof typeof ids) => ({
          id_usuario: ids[token],
          nombre: token,
          rol: rol(token),
        }),
      })
      .compile();
    db = m.get(PrismaService);
    const roles = await db.rol.findMany();
    await db.usuario.createMany({
      data: Object.entries(ids).map(([token, id_usuario]) => ({
        id_usuario,
        id_rol: roles.find((r) => r.codigo === rol(token))!.id_rol,
        nombre_usuario: 'Equipo prueba ' + token,
        activo: true,
      })),
    });
    await db.usuario.update({
      where: { id_usuario: ids.editor },
      data: { id_supervisor: ids.juan },
    });
    await db.usuario.update({
      where: { id_usuario: ids.otro },
      data: { id_supervisor: ids.maria },
    });
    app = m.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const token = req.headers['x-cuenta-prueba'];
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
  async function crear(
    editor = ids.editor,
    estado = 'pendiente_aprobacion',
    papelera = false,
  ) {
    const n = await db.noticia.create({
      data: {
        id_usuario_editor: editor,
        slug: 'equipo-' + randomUUID(),
        enviada_papelera_en: papelera ? new Date() : null,
        versiones: {
          create: {
            numero: 1,
            titulo: 'Contenido reservado prueba',
            resumen_breve: 'Texto que debe desaparecer',
            cuerpo_html: '<p>Contenido privado</p>',
            estado_trabajo: estado,
            enviada_en: estado === 'borrador' ? null : new Date(),
          },
        },
      },
      include: { versiones: true },
    });
    noticias.push(n.id_noticia);
    return n;
  }
  it('aísla listados, detalle, historial y decisiones por equipo', async () => {
    const n = await crear();
    await crear(ids.otro);
    const r = await api()
      .get('/api/supervision/noticias?id_usuario_editor=' + ids.editor)
      .set('x-cuenta-prueba', 'juan')
      .expect(200);
    expect(
      r.body.elementos.map((x: { id_noticia: string }) => x.id_noticia),
    ).toContain(n.id_noticia);
    const ajena = await api()
      .get('/api/supervision/noticias?id_usuario_editor=' + ids.editor)
      .set('x-cuenta-prueba', 'maria')
      .expect(200);
    expect(ajena.body.total).toBe(0);
    for (const ruta of ['', '/historial'])
      await api()
        .get('/api/supervision/noticias/' + n.id_noticia + ruta)
        .set('x-cuenta-prueba', 'maria')
        .expect(404);
    await api()
      .post('/api/supervision/noticias/' + n.id_noticia + '/devolver')
      .set('x-cuenta-prueba', 'maria')
      .send({
        id_version_noticia: n.versiones[0].id_version_noticia,
        observaciones: 'No corresponde a mi equipo',
      })
      .expect(404);
  });
  it('solo el administrador reasigna y cambia inmediatamente la autorización', async () => {
    const n = await crear();
    await api()
      .patch('/api/usuarios/' + ids.editor + '/supervisor')
      .set('x-cuenta-prueba', 'editor')
      .send({ id_supervisor: ids.maria })
      .expect(403);
    await api()
      .patch('/api/usuarios/' + ids.editor + '/supervisor')
      .set('x-cuenta-prueba', 'admin')
      .send({ id_supervisor: ids.maria })
      .expect(200);
    await api()
      .get('/api/supervision/noticias/' + n.id_noticia)
      .set('x-cuenta-prueba', 'juan')
      .expect(404);
    await api()
      .get('/api/supervision/noticias/' + n.id_noticia)
      .set('x-cuenta-prueba', 'maria')
      .expect(200);
    await api()
      .patch('/api/usuarios/' + ids.editor + '/supervisor')
      .set('x-cuenta-prueba', 'admin')
      .send({ id_supervisor: ids.otro })
      .expect(409);
    expect(
      (
        await db.usuario.findUniqueOrThrow({
          where: { id_usuario: ids.editor },
        })
      ).id_supervisor,
    ).toBe(ids.maria);
  });
  it.each(['editor', 'admin'])(
    'elimina contenido, copias y eventos antiguos; audita actor %s sin texto',
    async (actor) => {
      const n = await crear(ids.editor, 'cerrada', true);
      await db.revisionEditorial.create({
        data: {
          id_version_noticia: n.versiones[0].id_version_noticia,
          id_usuario_supervisor: ids.juan,
          decision: 'aprobada',
          contenido_evaluado: {
            titulo: 'Contenido reservado prueba',
            cuerpo_html: 'Contenido privado',
          },
        },
      });
      await db.eventoHistorial.create({
        data: {
          id_noticia: n.id_noticia,
          id_version_noticia: n.versiones[0].id_version_noticia,
          id_usuario_actor: ids.editor,
          origen: 'usuario',
          accion: 'copia_prueba',
          detalle: { cuerpo: 'Contenido privado' },
        },
      });
      const ruta =
        actor === 'admin'
          ? '/api/administracion/noticias/papelera/'
          : '/api/noticias/papelera/';
      const datos = {
        id_version_noticia: n.versiones[0].id_version_noticia,
        titulo_confirmacion: 'Contenido reservado prueba',
      };
      await api()
        .delete(ruta + n.id_noticia)
        .set('x-cuenta-prueba', actor)
        .send({ ...datos, titulo_confirmacion: 'incorrecto' })
        .expect(400);
      await api()
        .delete(ruta + n.id_noticia)
        .set('x-cuenta-prueba', actor)
        .send(datos)
        .expect(200);
      expect(
        await db.noticia.findUnique({ where: { id_noticia: n.id_noticia } }),
      ).toBeNull();
      expect(
        await db.versionNoticia.count({ where: { id_noticia: n.id_noticia } }),
      ).toBe(0);
      expect(
        await db.revisionEditorial.count({
          where: { id_version_noticia: n.versiones[0].id_version_noticia },
        }),
      ).toBe(0);
      const audit = await db.eventoHistorial.findMany({
        where: { id_elemento: n.id_noticia },
      });
      expect(audit).toHaveLength(1);
      expect(audit[0].id_usuario_actor).toBe(ids[actor as keyof typeof ids]);
      expect(JSON.stringify(audit)).not.toMatch(
        /Contenido privado|Contenido reservado prueba|Texto que debe desaparecer/,
      );
    },
  );
  it('el administrador administra todos los equipos, pero no borra una noticia publicada ni ajena el Editor', async () => {
    const n = await crear(ids.otro, 'cerrada', true);
    await db.noticia.update({
      where: { id_noticia: n.id_noticia },
      data: {
        estado_publicacion: 'publicada',
        id_version_publica: n.versiones[0].id_version_noticia,
      },
    });
    const body = {
      id_version_noticia: n.versiones[0].id_version_noticia,
      titulo_confirmacion: 'Contenido reservado prueba',
    };
    await api()
      .delete('/api/noticias/papelera/' + n.id_noticia)
      .set('x-cuenta-prueba', 'editor')
      .send(body)
      .expect(404);
    await api()
      .delete('/api/administracion/noticias/papelera/' + n.id_noticia)
      .set('x-cuenta-prueba', 'admin')
      .send(body)
      .expect(409);
    await api()
      .get('/api/administracion/noticias')
      .set('x-cuenta-prueba', 'juan')
      .expect(403);
    await api()
      .get('/api/administracion/noticias/papelera')
      .set('x-cuenta-prueba', 'admin')
      .expect(200);
  });
  it('el listado conserva el Supervisor guardado tras volver a consultar Usuarios', async () => {
    const r = await api()
      .get('/api/usuarios?buscar=Equipo%20prueba%20editor')
      .set('x-cuenta-prueba', 'admin')
      .expect(200);
    const editor = r.body.elementos.find(
      (u: { id_usuario: string }) => u.id_usuario === ids.editor,
    );
    expect(editor.id_supervisor).toBe(ids.maria);
    expect(editor.supervisor_asignado.nombre_usuario).toBe(
      'Equipo prueba maria',
    );
  });
  it('oculta borradores al administrador también por URL y no filtra contenido de correcciones no enviadas', async () => {
    const borrador = await crear(ids.editor, 'borrador');
    await api()
      .get('/api/supervision/noticias/' + borrador.id_noticia)
      .set('x-cuenta-prueba', 'admin')
      .expect(404);
    const n = await crear(ids.editor, 'cerrada');
    await db.noticia.update({
      where: { id_noticia: n.id_noticia },
      data: {
        id_version_publica: n.versiones[0].id_version_noticia,
        estado_publicacion: 'publicada',
      },
    });
    const v = await db.versionNoticia.create({
      data: {
        id_noticia: n.id_noticia,
        numero: 2,
        titulo: 'BORRADOR-SECRETO-NO-ENVIADO',
        cuerpo_html: '<p>SECRETO-PRIVADO</p>',
      },
    });
    await db.eventoHistorial.create({
      data: {
        id_noticia: n.id_noticia,
        id_version_noticia: v.id_version_noticia,
        id_usuario_actor: ids.editor,
        origen: 'usuario',
        accion: 'borrador_guardado',
        detalle: { titulo: v.titulo },
      },
    });
    for (const ruta of [
      '/api/administracion/noticias',
      '/api/supervision/noticias',
      '/api/supervision/noticias/' + n.id_noticia,
      '/api/supervision/noticias/' + n.id_noticia + '/historial',
    ]) {
      const r = await api()
        .get(ruta)
        .set('x-cuenta-prueba', 'admin')
        .expect(200);
      expect(JSON.stringify(r.body)).not.toMatch(
        /BORRADOR-SECRETO-NO-ENVIADO|SECRETO-PRIVADO/,
      );
      if (Array.isArray(r.body.elementos))
        expect(
          r.body.elementos.some(
            (x: { id_noticia: string }) => x.id_noticia === borrador.id_noticia,
          ),
        ).toBe(false);
    }
  });
  it('permite cambiar Editor y Supervisor, audita y protege los equipos existentes', async () => {
    const id = randomUUID();
    usuarios.push(id);
    const rolEditor = await db.rol.findUniqueOrThrow({
      where: { codigo: 'editor' },
    });
    await db.usuario.create({
      data: {
        id_usuario: id,
        id_rol: rolEditor.id_rol,
        nombre_usuario: 'Cambio de perfil prueba',
        activo: true,
        id_supervisor: ids.juan,
      },
    });
    const ruta = '/api/usuarios/' + id + '/perfil';
    await api()
      .patch(ruta)
      .set('x-cuenta-prueba', 'editor')
      .send({ rol: 'supervisor' })
      .expect(403);
    await api()
      .patch(ruta)
      .set('x-cuenta-prueba', 'admin')
      .send({ rol: 'supervisor' })
      .expect(200);
    let cuenta = await db.usuario.findUniqueOrThrow({
      where: { id_usuario: id },
      include: { rol: true },
    });
    expect(cuenta.rol.codigo).toBe('supervisor');
    expect(cuenta.id_supervisor).toBeNull();
    await api()
      .patch(ruta)
      .set('x-cuenta-prueba', 'admin')
      .send({ rol: 'editor', id_supervisor: ids.maria })
      .expect(200);
    cuenta = await db.usuario.findUniqueOrThrow({
      where: { id_usuario: id },
      include: { rol: true },
    });
    expect(cuenta.rol.codigo).toBe('editor');
    expect(cuenta.id_supervisor).toBe(ids.maria);
    expect(
      await db.eventoHistorial.count({
        where: { id_elemento: id, accion: 'perfil_usuario_modificado' },
      }),
    ).toBe(2);
    await api()
      .patch('/api/usuarios/' + ids.maria + '/perfil')
      .set('x-cuenta-prueba', 'admin')
      .send({ rol: 'editor', id_supervisor: ids.juan })
      .expect(409);
    await api()
      .patch('/api/usuarios/' + ids.admin + '/perfil')
      .set('x-cuenta-prueba', 'admin')
      .send({ rol: 'supervisor' })
      .expect(403);
  });
  afterAll(async () => {
    if (db) {
      await db.noticia.updateMany({
        where: { id_noticia: { in: noticias } },
        data: { id_version_publica: null },
      });
      await db.eventoHistorial.deleteMany({
        where: {
          OR: [
            { id_usuario_actor: { in: usuarios } },
            { id_noticia: { in: noticias } },
          ],
        },
      });
      await db.revisionEditorial.deleteMany({
        where: { version: { id_noticia: { in: noticias } } },
      });
      await db.versionNoticia.deleteMany({
        where: { id_noticia: { in: noticias } },
      });
      await db.noticia.deleteMany({ where: { id_noticia: { in: noticias } } });
      await db.usuario.updateMany({
        where: { id_usuario: { in: usuarios } },
        data: { id_supervisor: null },
      });
      await db.usuario.deleteMany({ where: { id_usuario: { in: usuarios } } });
    }
    await app?.close();
  });
});
