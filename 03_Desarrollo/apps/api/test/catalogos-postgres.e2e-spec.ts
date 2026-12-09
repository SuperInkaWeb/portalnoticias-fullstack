import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { randomUUID } from 'node:crypto';
import { CatalogosModule } from '../src/catalogos/catalogos.module';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';

const conPostgres =
  process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;

conPostgres('Catálogos con PostgreSQL', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const secciones: string[] = [];
  const etiquetas: string[] = [];
  const prefijo = 'Prueba ' + randomUUID();
  const base = '/api/catalogos';

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [CatalogosModule],
    })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (_emisor: string, _sujeto: string, rol: string) =>
          Promise.resolve({ nombre: 'Prueba', rol }),
      })
      .compile();
    prisma = modulo.get(PrismaService);
    app = modulo.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const rol = req.header('x-rol-prueba');
      if (rol) {
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: rol,
            idTokenClaims: { iss: 'https://prueba.example/', sub: 'prueba' },
          },
        });
      }
      next();
    });
    configurarApi(app);
    await app.init();
  });

  afterAll(async () => {
    try {
      await prisma.etiqueta.deleteMany({
        where: { id_etiqueta: { in: etiquetas } },
      });
      await prisma.categoria.deleteMany({
        where: { id_seccion: { in: secciones } },
      });
      await prisma.seccion.deleteMany({
        where: { id_seccion: { in: secciones } },
      });
    } finally {
      await app.close();
    }
  });

  it('persiste secciones y categorías y aplica desactivación lógica', async () => {
    const crearSeccion = async (nombre: string) => {
      const respuesta = await request(app.getHttpServer())
        .post(base + '/secciones')
        .set('x-rol-prueba', 'superadmin')
        .send({ nombre_seccion: nombre, orden: 10 })
        .expect(201);
      const dato = respuesta.body as { id_seccion: string };
      secciones.push(dato.id_seccion);
      return dato.id_seccion;
    };
    const id = await crearSeccion(prefijo);
    const otroId = await crearSeccion(prefijo + ' otra');
    await request(app.getHttpServer())
      .post(base + '/secciones')
      .set('x-rol-prueba', 'superadmin')
      .send({ nombre_seccion: '  ' + prefijo + '  ', orden: 0 })
      .expect(409);
    await request(app.getHttpServer())
      .patch(base + '/secciones/' + id)
      .set('x-rol-prueba', 'superadmin')
      .send({ nombre_seccion: prefijo + ' editada', orden: 11 })
      .expect(200);
    const detalle = await request(app.getHttpServer())
      .get(base + '/secciones/' + id)
      .set('x-rol-prueba', 'superadmin')
      .expect(200);
    expect(detalle.body).toMatchObject({
      nombre_seccion: prefijo + ' editada',
      orden: 11,
    });

    const datos = { id_seccion: id, nombre_categoria: 'Tema', orden: 0 };
    const respuesta = await request(app.getHttpServer())
      .post(base + '/categorias')
      .set('x-rol-prueba', 'superadmin')
      .send(datos)
      .expect(201);
    const categoria = respuesta.body as { id_categoria: string };
    const rutaCategoria = base + '/categorias/' + categoria.id_categoria;
    await request(app.getHttpServer())
      .post(base + '/categorias')
      .set('x-rol-prueba', 'superadmin')
      .send(datos)
      .expect(409);
    await request(app.getHttpServer())
      .post(base + '/categorias')
      .set('x-rol-prueba', 'superadmin')
      .send({ ...datos, id_seccion: otroId })
      .expect(201);
    await request(app.getHttpServer())
      .post(base + '/categorias')
      .set('x-rol-prueba', 'superadmin')
      .send({ ...datos, id_seccion: randomUUID() })
      .expect(404);
    await request(app.getHttpServer())
      .patch(rutaCategoria)
      .set('x-rol-prueba', 'superadmin')
      .send({ nombre_categoria: 'Tema editado', orden: 5 })
      .expect(200);
    const detalleCategoria = await request(app.getHttpServer())
      .get(rutaCategoria)
      .set('x-rol-prueba', 'superadmin')
      .expect(200);
    expect(detalleCategoria.body).toMatchObject({
      nombre_categoria: 'Tema editado',
      orden: 5,
    });
    const listado = await request(app.getHttpServer())
      .get(base + '/categorias?id_seccion=' + id)
      .expect(200);
    expect(listado.body).toHaveLength(1);

    await request(app.getHttpServer())
      .patch(base + '/secciones/' + id)
      .set('x-rol-prueba', 'superadmin')
      .send({ activo: false })
      .expect(200);
    await request(app.getHttpServer())
      .get(base + '/categorias?id_seccion=' + id)
      .expect(200)
      .expect([]);
    const internos = await request(app.getHttpServer())
      .get(base + '/administracion/categorias?id_seccion=' + id)
      .set('x-rol-prueba', 'superadmin')
      .expect(200);
    expect(internos.body).toHaveLength(1);
    await request(app.getHttpServer())
      .post(base + '/categorias')
      .set('x-rol-prueba', 'superadmin')
      .send({ ...datos, nombre_categoria: 'Otro' })
      .expect(409);
    await request(app.getHttpServer())
      .patch(rutaCategoria)
      .set('x-rol-prueba', 'superadmin')
      .send({ activo: false })
      .expect(200);
    await request(app.getHttpServer())
      .patch(rutaCategoria)
      .set('x-rol-prueba', 'superadmin')
      .send({ activo: true })
      .expect(409);
    await request(app.getHttpServer())
      .patch(base + '/secciones/' + id)
      .set('x-rol-prueba', 'superadmin')
      .send({ activo: true })
      .expect(200);
    await request(app.getHttpServer())
      .get(base + '/categorias?id_seccion=' + id)
      .expect(200)
      .expect([]);
    await request(app.getHttpServer())
      .patch(rutaCategoria)
      .set('x-rol-prueba', 'superadmin')
      .send({ activo: true })
      .expect(200);
    await request(app.getHttpServer())
      .patch(rutaCategoria)
      .set('x-rol-prueba', 'superadmin')
      .send({ id_seccion: otroId })
      .expect(400);
  });

  it('normaliza etiquetas, evita duplicados simultáneos y conserva las inactivas', async () => {
    const nombre = prefijo + ' Música Urbana';
    const crear = (nombre_etiqueta: string) =>
      request(app.getHttpServer())
        .post(base + '/etiquetas')
        .set('x-rol-prueba', 'superadmin')
        .send({ nombre_etiqueta });
    const resultados = await Promise.all([
      crear(nombre),
      crear('  ' + prefijo.toUpperCase() + '  Música   Urbana  '),
    ]);
    expect(resultados.map((r) => r.status).sort()).toEqual([201, 409]);
    const creada = resultados.find((r) => r.status === 201)!;
    const etiqueta = creada.body as { id_etiqueta: string };
    etiquetas.push(etiqueta.id_etiqueta);
    const ruta = base + '/etiquetas/' + etiqueta.id_etiqueta;
    const listadas = await request(app.getHttpServer())
      .get(base + '/etiquetas')
      .query({ buscar: prefijo.toUpperCase(), limite: 1 })
      .expect(200);
    expect(listadas.body).toHaveLength(1);
    expect(listadas.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id_etiqueta: etiqueta.id_etiqueta }),
      ]),
    );
    await request(app.getHttpServer())
      .patch(ruta)
      .set('x-rol-prueba', 'superadmin')
      .send({ nombre_etiqueta: nombre + ' editada' })
      .expect(200);
    await request(app.getHttpServer())
      .get(ruta)
      .set('x-rol-prueba', 'superadmin')
      .expect(200);
    await request(app.getHttpServer())
      .patch(ruta)
      .set('x-rol-prueba', 'superadmin')
      .send({ activo: false })
      .expect(200);
    await request(app.getHttpServer())
      .get(base + '/etiquetas')
      .query({ buscar: prefijo })
      .expect(200)
      .expect([]);
    const internas = await request(app.getHttpServer())
      .get(base + '/administracion/etiquetas')
      .query({ buscar: prefijo })
      .set('x-rol-prueba', 'superadmin')
      .expect(200);
    expect(internas.body).toHaveLength(1);
    await crear(nombre + ' editada').expect(409);
    await request(app.getHttpServer())
      .patch(ruta)
      .set('x-rol-prueba', 'superadmin')
      .send({ activo: true })
      .expect(200);
    for (const datos of [
      { nombre_etiqueta: ' ' },
      { nombre_etiqueta: null },
      { activo: null },
      { nombre_normalizado_etiqueta: 'manual' },
    ]) {
      await request(app.getHttpServer())
        .patch(ruta)
        .set('x-rol-prueba', 'superadmin')
        .send(datos)
        .expect(400);
    }
    for (const datos of [
      { nombre_etiqueta: '' },
      { nombre_etiqueta: null },
      {},
    ]) {
      await request(app.getHttpServer())
        .post(base + '/etiquetas')
        .set('x-rol-prueba', 'superadmin')
        .send(datos)
        .expect(400);
    }
    await request(app.getHttpServer())
      .get(base + '/etiquetas')
      .query({ buscar: ' ' })
      .expect(400);
  });

  it.each(['editor', 'supervisor', ''])(
    'rechaza administración para %s',
    async (rol) => {
      for (const ruta of ['secciones', 'categorias', 'etiquetas']) {
        await request(app.getHttpServer())
          .post(base + '/' + ruta)
          .set('x-rol-prueba', rol)
          .send({})
          .expect(rol ? 403 : 401);
        await request(app.getHttpServer())
          .patch(base + '/' + ruta + '/' + randomUUID())
          .set('x-rol-prueba', rol)
          .send({})
          .expect(rol ? 403 : 401);
        await request(app.getHttpServer())
          .get(base + '/administracion/' + ruta)
          .set('x-rol-prueba', rol)
          .expect(rol ? 403 : 401);
      }
    },
  );

  it.each([
    { nombre_seccion: '   ', orden: 1 },
    { nombre_seccion: null, orden: 1 },
    { nombre_seccion: 'Prueba', orden: -1 },
    { nombre_seccion: 'Prueba', orden: '1' },
    { nombre_seccion: 'Prueba', orden: 1, extra: true },
  ])('valida entradas %j', async (datos) => {
    await request(app.getHttpServer())
      .post(base + '/secciones')
      .set('x-rol-prueba', 'superadmin')
      .send(datos)
      .expect(400);
  });

  it('valida identificadores, null y registros inexistentes', async () => {
    await request(app.getHttpServer())
      .get(base + '/categorias?id_seccion=incorrecto')
      .expect(400);
    for (const ruta of ['secciones', 'categorias', 'etiquetas']) {
      await request(app.getHttpServer())
        .get(base + '/' + ruta + '/incorrecto')
        .set('x-rol-prueba', 'superadmin')
        .expect(400);
      await request(app.getHttpServer())
        .patch(base + '/' + ruta + '/' + randomUUID())
        .set('x-rol-prueba', 'superadmin')
        .send({ activo: null })
        .expect(400);
      await request(app.getHttpServer())
        .patch(base + '/' + ruta + '/' + randomUUID())
        .set('x-rol-prueba', 'superadmin')
        .send({ activo: false })
        .expect(404);
    }
  });
});
