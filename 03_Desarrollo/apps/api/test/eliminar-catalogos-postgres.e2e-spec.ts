import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { CatalogosModule } from '../src/catalogos/catalogos.module';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import type { Prisma } from '../src/generado/prisma/client';
import { configurarApi } from '../src/configurar-api';
const suite = process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;
suite('Eliminación de catálogos desactivados con PostgreSQL', () => {
  let app: INestApplication<App>, db: PrismaService;
  const admin = randomUUID(),
    editor = randomUUID(),
    secciones: string[] = [],
    categorias: string[] = [],
    etiquetas: string[] = [],
    noticias: string[] = [];
  type Tipo = 'secciones' | 'categorias' | 'etiquetas';
  const api = () => request(app.getHttpServer());
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [CatalogosModule] })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (_e: string, _s: string, rol: string) => ({
          id_usuario: rol === 'superadmin' ? admin : editor,
          nombre: 'Prueba',
          rol,
        }),
      })
      .compile();
    db = mod.get(PrismaService);
    for (const [id, codigo] of [
      [admin, 'superadmin'],
      [editor, 'editor'],
    ]) {
      const rol = await db.rol.findUniqueOrThrow({ where: { codigo } });
      await db.usuario.create({
        data: {
          id_usuario: id,
          id_rol: rol.id_rol,
          nombre_usuario: 'Prueba catálogo',
          activo: true,
        },
      });
    }
    app = mod.createNestApplication();
    app.useLogger(false);
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const rol = req.header('x-rol');
      if (rol)
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: rol,
            idTokenClaims: { iss: 'https://prueba.invalid/', sub: rol },
          },
        });
      next();
    });
    configurarApi(app);
    await app.init();
  });
  afterAll(async () => {
    await db.eventoHistorial.deleteMany({ where: { id_usuario_actor: admin } });
    await db.versionEtiqueta.deleteMany({
      where: { version: { id_noticia: { in: noticias } } },
    });
    await db.versionNoticia.deleteMany({
      where: { id_noticia: { in: noticias } },
    });
    await db.noticia.deleteMany({ where: { id_noticia: { in: noticias } } });
    await db.categoria.deleteMany({
      where: { id_categoria: { in: categorias } },
    });
    await db.seccion.deleteMany({ where: { id_seccion: { in: secciones } } });
    await db.etiqueta.deleteMany({ where: { id_etiqueta: { in: etiquetas } } });
    await db.usuario.deleteMany({
      where: { id_usuario: { in: [admin, editor] } },
    });
    await app.close();
  });
  async function crear(
    tipo: Tipo,
    activo = true,
  ): Promise<{ id: string; nombre: string; seccion?: string }> {
    const nombre = 'Prueba ' + randomUUID();
    if (tipo === 'secciones') {
      const r = await db.seccion.create({
        data: { nombre_seccion: nombre, orden: 0, activo },
      });
      secciones.push(r.id_seccion);
      return { id: r.id_seccion, nombre, seccion: r.id_seccion };
    }
    if (tipo === 'etiquetas') {
      const r = await db.etiqueta.create({
        data: {
          nombre_etiqueta: nombre,
          nombre_normalizado_etiqueta: nombre.toLowerCase(),
          activo,
        },
      });
      etiquetas.push(r.id_etiqueta);
      return { id: r.id_etiqueta, nombre, seccion: undefined };
    }
    const padre = await crear('secciones');
    const r = await db.categoria.create({
      data: {
        nombre_categoria: nombre,
        id_seccion: padre.id,
        orden: 0,
        activo,
      },
    });
    categorias.push(r.id_categoria);
    return { id: r.id_categoria, nombre, seccion: padre.id };
  }
  const quitar = (tipo: Tipo, id: string, nombre: string, rol = 'superadmin') =>
    api()
      .delete('/api/catalogos/' + tipo + '/' + id)
      .set('x-rol', rol)
      .send({ nombre_confirmacion: nombre });
  it.each(['secciones', 'categorias', 'etiquetas'] as const)(
    'exige desactivación, nombre exacto y elimina %s con auditoría',
    async (tipo) => {
      const r = await crear(tipo);
      await quitar(tipo, r.id, r.nombre).expect(409);
      await api()
        .patch('/api/catalogos/' + tipo + '/' + r.id)
        .set('x-rol', 'superadmin')
        .send({ activo: false })
        .expect(200);
      await quitar(tipo, r.id, r.nombre.toUpperCase()).expect(400);
      await quitar(tipo, r.id, ' ' + r.nombre).expect(400);
      await quitar(tipo, r.id, r.nombre).expect(200);
      await quitar(tipo, r.id, r.nombre).expect(404);
      expect(
        await db.eventoHistorial.count({
          where: {
            id_usuario_actor: admin,
            id_elemento: r.id,
            accion: 'catalogo_eliminado',
          },
        }),
      ).toBe(1);
    },
  );
  it.each(['secciones', 'categorias', 'etiquetas'] as const)(
    'conserva %s referenciadas por borradores e historial',
    async (tipo) => {
      const r = await crear(tipo, false);
      const n = await db.noticia.create({
        data: {
          id_usuario_editor: editor,
          slug: randomUUID(),
          versiones: {
            create: {
              numero: 1,
              titulo: 'Noticia vinculada al catálogo de prueba',
              ...(tipo === 'secciones'
                ? { id_seccion: r.id }
                : tipo === 'categorias'
                  ? { id_seccion: r.seccion, id_categoria: r.id }
                  : {}),
            },
          },
        },
        include: { versiones: true },
      });
      noticias.push(n.id_noticia);
      if (tipo === 'etiquetas')
        await db.versionEtiqueta.create({
          data: {
            id_version_noticia: n.versiones[0].id_version_noticia,
            id_etiqueta: r.id,
          },
        });
      await quitar(tipo, r.id, r.nombre).expect(409);
      await api()
        .get('/api/catalogos/' + tipo + '/' + r.id)
        .set('x-rol', 'superadmin')
        .expect(200);
    },
  );
  it('no elimina categorías en cascada al eliminar una sección', async () => {
    const c = await crear('categorias', false);
    await db.seccion.update({
      where: { id_seccion: c.seccion! },
      data: { activo: false },
    });
    const s = await db.seccion.findUniqueOrThrow({
      where: { id_seccion: c.seccion! },
    });
    await quitar('secciones', s.id_seccion, s.nombre_seccion).expect(409);
    expect(await db.categoria.count({ where: { id_categoria: c.id } })).toBe(1);
  });
  it('exige sesión, rol, cuenta activa y cuerpo válido', async () => {
    const r = await crear('etiquetas', false);
    await api()
      .delete('/api/catalogos/etiquetas/' + r.id)
      .send({ nombre_confirmacion: r.nombre })
      .expect(401);
    for (const rol of ['editor', 'supervisor'])
      await quitar('etiquetas', r.id, r.nombre, rol).expect(403);
    await api()
      .delete('/api/catalogos/etiquetas/' + r.id)
      .set('x-rol', 'superadmin')
      .send({ nombre_confirmacion: r.nombre, otro: true })
      .expect(400);
    await db.usuario.update({
      where: { id_usuario: admin },
      data: { activo: false },
    });
    try {
      await quitar('etiquetas', r.id, r.nombre).expect(403);
    } finally {
      await db.usuario.update({
        where: { id_usuario: admin },
        data: { activo: true },
      });
    }
  });
  it('revierte la eliminación si falla el registro del historial', async () => {
    const r = await crear('etiquetas', false);
    const original = db.$transaction.bind(db) as typeof db.$transaction;
    const ejecutar = (
      operacion: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ): Promise<unknown> =>
      original(async (tx: Prisma.TransactionClient) => {
        const evento = jest
          .spyOn(tx.eventoHistorial, 'create')
          .mockRejectedValueOnce(new Error('Fallo de prueba'));
        try {
          return await operacion(tx);
        } finally {
          evento.mockRestore();
        }
      });
    const fallo = jest
      .spyOn(db, '$transaction')
      .mockImplementationOnce(ejecutar);
    try {
      await quitar('etiquetas', r.id, r.nombre).expect(500);
      expect(await db.etiqueta.count({ where: { id_etiqueta: r.id } })).toBe(1);
    } finally {
      fallo.mockRestore();
    }
  });
});
