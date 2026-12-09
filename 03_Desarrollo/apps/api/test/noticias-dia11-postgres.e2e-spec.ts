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

conPostgres('Día 11 - validaciones y filtros con PostgreSQL', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const editores = [randomUUID(), randomUUID()];
  const base = '/api/noticias';
  type Noticia = {
    id_noticia: string;
    slug: string;
    versiones: { id_version_noticia: string }[];
  };
  type Pagina = { total: number; total_paginas: number; elementos: Noticia[] };

  const crear = async (titulo: string, cuenta = '0'): Promise<Noticia> => {
    const respuesta = await request(app.getHttpServer())
      .post(base + '/borradores')
      .set('x-editor-prueba', cuenta)
      .send({ titulo })
      .expect(201);
    return respuesta.body as Noticia;
  };

  const limpiar = async () => {
    const noticias = { id_usuario_editor: { in: editores } };
    await prisma.redireccionNoticia.deleteMany({
      where: { noticia: noticias },
    });
    await prisma.eventoHistorial.deleteMany({
      where: { id_usuario_actor: { in: editores } },
    });
    await prisma.versionNoticia.deleteMany({ where: { noticia: noticias } });
    await prisma.noticia.deleteMany({ where: noticias });
  };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [NoticiasModule] })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (_emisor: string, _sujeto: string, token: string) => ({
          id_usuario: editores[Number(token)],
          nombre: 'Editor prueba',
          rol: 'editor',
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
        nombre_usuario: 'Prueba día 11',
        activo: true,
      })),
    });
    app = modulo.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const token = req.header('x-editor-prueba');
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

  it('genera slugs legibles únicos ante concurrencia y respeta direcciones históricas', async () => {
    const marca = randomUUID();
    const titulo = '¡Café, NIÑEZ y política! ' + marca;
    const slugBase = 'cafe-ninez-y-politica-' + marca;
    const noticias = await Promise.all([
      crear(titulo),
      crear(titulo, '1'),
      crear(titulo),
    ]);
    expect(noticias.map((n) => n.slug).sort()).toEqual(
      [slugBase, slugBase + '-2', slugBase + '-3'].sort(),
    );
    const noticia = noticias[0];
    await request(app.getHttpServer())
      .patch(base + '/' + noticia.id_noticia + '/borrador')
      .set('x-editor-prueba', '0')
      .send({ titulo: 'Título corregido' })
      .expect(200)
      .expect(({ body }: { body: Noticia }) =>
        expect(body.slug).toBe(noticia.slug),
      );
    await prisma.redireccionNoticia.create({
      data: {
        id_noticia: noticia.id_noticia,
        slug_anterior: 'direccion-reservada-' + marca,
      },
    });
    expect((await crear('Dirección reservada ' + marca)).slug).toBe(
      'direccion-reservada-' + marca + '-2',
    );
    expect((await crear('📰 🗞️')).slug).toMatch(/^noticia-[0-9a-f-]{36}$/);
  });

  it('acepta los límites exactos y rechaza fechas imposibles y valores fuera de rango', async () => {
    const noticia = await crear('á'.repeat(140));
    await request(app.getHttpServer())
      .patch(base + '/' + noticia.id_noticia + '/borrador')
      .set('x-editor-prueba', '0')
      .send({
        resumen_breve: 'ñ '.repeat(300).trim(),
        fecha_hecho: '2024-02-29',
      })
      .expect(200);
    for (const datos of [
      { titulo: 'á'.repeat(141) },
      { resumen_breve: 'ñ '.repeat(301).trim() },
      { titulo: null },
      { titulo: '  ' },
      { fecha_hecho: '0000-01-01' },
      { fecha_hecho: '1900-02-29' },
      { fecha_hecho: '2026-04-31' },
      { fecha_hecho: '2026-11-19T12:00:00Z' },
    ]) {
      await request(app.getHttpServer())
        .patch(base + '/' + noticia.id_noticia + '/borrador')
        .set('x-editor-prueba', '0')
        .send(datos)
        .expect(400);
    }
    const version = await prisma.versionNoticia.findUniqueOrThrow({
      where: { id_version_noticia: noticia.versiones[0].id_version_noticia },
    });
    expect(version.titulo).toBe('á'.repeat(140));
    expect(version.resumen_breve).toBe('ñ '.repeat(300).trim());
    expect(version.fecha_hecho?.toISOString()).toBe('2024-02-29T00:00:00.000Z');
  });

  it('combina filtros y pagina con totales coherentes, sin incluir papelera, temas ajenos ni versiones antiguas', async () => {
    const a = await crear('Café 100%_literal');
    const b = await crear('Café común');
    const devuelta = await crear('Café devuelto');
    const pendiente = await crear('Café antiguo');
    const papelera = await crear('Café descartado');
    await crear('Café ajeno', '1');
    await prisma.versionNoticia.update({
      where: { id_version_noticia: devuelta.versiones[0].id_version_noticia },
      data: { estado_trabajo: 'devuelta' },
    });
    await prisma.versionNoticia.create({
      data: {
        id_noticia: pendiente.id_noticia,
        numero: 2,
        titulo: 'Título pendiente',
        estado_trabajo: 'pendiente_aprobacion',
      },
    });
    await prisma.noticia.update({
      where: { id_noticia: papelera.id_noticia },
      data: { enviada_papelera_en: new Date() },
    });
    await prisma.noticia.updateMany({
      where: { id_usuario_editor: editores[0] },
      data: { actualizada_en: new Date('2026-11-19T12:00:00Z') },
    });
    const consultar = async (consulta: string): Promise<Pagina> => {
      const respuesta = await request(app.getHttpServer())
        .get(base + '/borradores?' + consulta)
        .set('x-editor-prueba', '0')
        .expect(200);
      return respuesta.body as Pagina;
    };
    const pagina1 = await consultar('limite=2&pagina=1&buscar=CAFÉ');
    const pagina2 = await consultar('limite=2&pagina=2&buscar=CAFÉ');
    expect(pagina1.total).toBe(3);
    expect(pagina1.total_paginas).toBe(2);
    expect(pagina2.total).toBe(3);
    expect(pagina2.elementos).toHaveLength(1);
    const ids = [...pagina1.elementos, ...pagina2.elementos].map(
      (n) => n.id_noticia,
    );
    expect(ids).toEqual(
      [a.id_noticia, b.id_noticia, devuelta.id_noticia].sort(),
    );
    const ultima = await consultar('limite=2&pagina=3&buscar=CAFÉ');
    expect(ultima.elementos).toEqual([]);
    expect(ultima.total).toBe(3);
    const devueltas = await consultar('buscar=CAFÉ&estado_trabajo=devuelta');
    expect(devueltas.elementos.map((n) => n.id_noticia)).toEqual([
      devuelta.id_noticia,
    ]);
    const literal = await consultar('buscar=' + encodeURIComponent('%_'));
    expect(literal.elementos.map((n) => n.id_noticia)).toEqual([a.id_noticia]);
    const sinResultados = await consultar(
      'buscar=' + encodeURIComponent("%' OR 1=1 --"),
    );
    expect(sinResultados).toMatchObject({
      total: 0,
      total_paginas: 0,
      elementos: [],
    });
  });

  it('cuenta el límite por la versión más reciente y admite una nueva creación tras pasar a revisión', async () => {
    const noticias: Noticia[] = [];
    for (let i = 0; i < 5; i++)
      noticias.push(await crear('Borrador antiguo ' + i + ' ' + randomUUID()));
    await prisma.versionNoticia.createMany({
      data: noticias.map((n) => ({
        id_noticia: n.id_noticia,
        numero: 2,
        titulo: 'Nueva versión pendiente',
        estado_trabajo: 'pendiente_aprobacion',
      })),
    });
    const nueva = await crear('Nuevo borrador ' + randomUUID());
    const respuesta = await request(app.getHttpServer())
      .get(base + '/borradores')
      .set('x-editor-prueba', '0')
      .expect(200);
    expect(respuesta.body as Pagina).toMatchObject({
      total: 1,
      total_paginas: 1,
    });
    expect((respuesta.body as Pagina).elementos[0].id_noticia).toBe(
      nueva.id_noticia,
    );
  });

  it('rechaza filtros vacíos, repetidos o desconocidos y paginación inválida', async () => {
    for (const consulta of [
      'buscar=%20%20',
      'buscar=a&buscar=b',
      'estado_trabajo=pendiente_aprobacion',
      'estado_trabajo=borrador&estado_trabajo=devuelta',
      'pagina=0',
      'pagina=1.5',
      'limite=101',
      'limite=-1',
      'pagina=1000000',
      'campo_extra=1',
    ]) {
      await request(app.getHttpServer())
        .get(base + '/borradores?' + consulta)
        .set('x-editor-prueba', '0')
        .expect(400);
    }
  });
});
