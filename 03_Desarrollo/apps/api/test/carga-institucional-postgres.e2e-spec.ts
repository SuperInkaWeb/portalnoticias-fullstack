import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/base-datos/prisma.service';
import { PublicoModule } from '../src/publico/publico.module';
import { NoticiasModule } from '../src/noticias/noticias.module';
import { ImportacionInstitucionalService } from '../src/noticias/importacion-institucional.service';
import { AccesoService } from '../src/acceso/acceso.service';
import type { Request, Response, NextFunction } from 'express';
import { configurarApi } from '../src/configurar-api';

const { cargarContenido } = require('../scripts/cargar-contenido-inicial.cjs');
const ejecutar =
  process.env.PRUEBAS_CARGA_INSTITUCIONAL === '1' ? describe : describe.skip;
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const identidad = {
  correo: 'editor@prueba.invalid',
  emisor: 'https://prueba.invalid/',
  sujeto: 'prueba|editor',
  conexion: 'prueba',
};
const manifiesto = (prefijo = 'institucional', cantidad = 14) => ({
  version: 1,
  articulos: Array.from({ length: cantidad }, (_, i) => ({
    tipo: 'articulo',
    sha256: hash(prefijo + i),
    ruta: `sintetico-${i}.docx`,
    titulo: `Noticia ${prefijo} ${i}`,
    antetitulo: 'Antetítulo de prueba',
    parrafos: ['Contenido original de prueba.'],
    autores: ['Firma original de prueba'],
    fuentes: ['https://fuente.invalid/'],
    seccion: 'Arte, diseño y moda',
    categoria: 'Literatura',
    resumen_breve: 'Resumen autorizado de prueba.',
    resumen_aprobado: true,
    estructura_pendiente: [] as string[],
  })),
});
const lote = manifiesto();
const digest = hash(JSON.stringify(lote));
const opciones = { digest, confirmacion: 'PUBLICAR 14 NOTICIAS' };

ejecutar('Carga institucional inicial aislada', () => {
  let prisma: PrismaService,
    app: INestApplication,
    servicio: ImportacionInstitucionalService;
  const editor = randomUUID(),
    admin = randomUUID(),
    tokenAdmin = randomUUID(),
    tokenEditor = randomUUID();
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL || '');
    if (
      url.hostname !== '127.0.0.1' ||
      url.pathname !== '/portal_institucional_qa'
    )
      throw new Error('Se requiere base aislada.');
    const module = await Test.createTestingModule({
      imports: [PublicoModule, NoticiasModule],
    }).compile();
    prisma = module.get(PrismaService);
    servicio = module.get(ImportacionInstitucionalService);
    const rolAdmin = await prisma.rol.findUniqueOrThrow({
      where: { codigo: 'superadmin' },
    });
    await prisma.usuario.create({
      data: {
        id_usuario: admin,
        id_rol: rolAdmin.id_rol,
        nombre_usuario: 'Administrador sintético',
        activo: true,
        identidades: {
          create: {
            emisor: identidad.emisor,
            sujeto: admin,
            conexion: 'prueba',
          },
        },
      },
    });
    const acceso = module.get(AccesoService);
    await acceso.registrarSesion(identidad.emisor, admin, tokenAdmin);
    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const cuenta = req.header('x-cuenta');
      if (cuenta)
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: cuenta === 'admin' ? tokenAdmin : tokenEditor,
            idTokenClaims: {
              iss: identidad.emisor,
              sub: cuenta === 'admin' ? admin : identidad.sujeto,
            },
          },
        });
      next();
    });
    app.useLogger(false);
    configurarApi(app);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });
  it('valida sin escritura teniendo únicamente un Superadministrador', async () => {
    const api = request(app.getHttpServer());
    expect(await prisma.usuario.count()).toBe(1);
    await api
      .post('/api/administracion/importacion-institucional/validar')
      .send({ manifiesto: lote })
      .expect(401);
    await api
      .post('/api/administracion/importacion-institucional/importar')
      .set('x-cuenta', 'admin')
      .send({ manifiesto: lote, digest })
      .expect(400);
    expect(
      (
        await api
          .post('/api/administracion/importacion-institucional/validar')
          .set('x-cuenta', 'admin')
          .send({ manifiesto: lote })
          .expect(201)
      ).body,
    ).toMatchObject({
      digest,
      preparadas: 14,
      insertadas: 0,
      existentes: 0,
      responsable: 'Administrador sintético',
    });
    const extenso = structuredClone(lote);
    for (const a of extenso.articulos)
      a.parrafos.push('Texto sintético. '.repeat(1000));
    await api
      .post('/api/administracion/importacion-institucional/validar')
      .set('x-cuenta', 'admin')
      .send({ manifiesto: extenso })
      .expect(201);
    expect(await prisma.noticia.count()).toBe(0);
    expect(await prisma.eventoHistorial.count()).toBe(0);
    expect(await prisma.firmaEditorial.count()).toBe(0);
    const incompleto = structuredClone(lote);
    incompleto.articulos[0].resumen_aprobado = false;
    await expect(
      servicio.procesar(admin, incompleto, opciones),
    ).rejects.toThrow(/Artículo 1/);
    const ambiguo = structuredClone(lote);
    ambiguo.articulos[0].estructura_pendiente.push('contradicción');
    await expect(servicio.procesar(admin, ambiguo, opciones)).rejects.toThrow(
      /Artículo 1/,
    );
    await expect(servicio.procesar(editor, lote, opciones)).rejects.toThrow(
      /Superadministrador/,
    );
    await expect(
      servicio.procesar(admin, lote, { digest, confirmacion: '' }),
    ).rejects.toThrow(/confirma/);
    expect(await prisma.usuario.count()).toBe(1);
  });
  it('revierte el lote entero ante un error en la última versión', async () => {
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION fallo_institucional_prueba() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.titulo = 'Noticia institucional 13' THEN RAISE EXCEPTION 'fallo sintético'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      'CREATE TRIGGER fallo_institucional_prueba BEFORE INSERT ON version_noticia FOR EACH ROW EXECUTE FUNCTION fallo_institucional_prueba()',
    );
    try {
      await expect(servicio.procesar(admin, lote, opciones)).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(
        'DROP TRIGGER fallo_institucional_prueba ON version_noticia',
      );
      await prisma.$executeRawUnsafe(
        'DROP FUNCTION fallo_institucional_prueba()',
      );
    }
    expect(await prisma.noticia.count()).toBe(0);
    expect(await prisma.versionNoticia.count()).toBe(0);
    expect(await prisma.eventoHistorial.count()).toBe(0);
    expect(await prisma.firmaEditorial.count()).toBe(0);
  });
  it('publica 14 versiones originales, visibles en listado, búsqueda, detalle y portada', async () => {
    const api = request(app.getHttpServer());
    expect(await prisma.usuario.count()).toBe(1);
    expect(
      (
        await api
          .post('/api/administracion/importacion-institucional/importar')
          .set('x-cuenta', 'admin')
          .send({ manifiesto: lote, ...opciones })
          .expect(201)
      ).body,
    ).toMatchObject({ preparadas: 14, insertadas: 14, existentes: 0 });
    expect(await prisma.usuario.count()).toBe(1);
    expect(
      await prisma.noticia.count({ where: { id_usuario_editor: admin } }),
    ).toBe(14);
    expect(
      await prisma.noticia.count({
        where: {
          id_usuario_editor: admin,
          editor: { rol: { codigo: 'superadmin' } },
        },
      }),
    ).toBe(14);
    await api
      .get('/api/administracion/noticias')
      .set('x-cuenta', 'admin')
      .expect(200);
    await api
      .post('/api/noticias/borradores')
      .set('x-cuenta', 'admin')
      .send({ titulo: 'Borrador no autorizado', formato: 'nota' })
      .expect(403);
    expect(await prisma.revisionEditorial.count()).toBe(0);
    expect(
      await prisma.eventoHistorial.count({
        where: {
          accion: 'publicacion_institucional_inicial',
          id_usuario_actor: admin,
        },
      }),
    ).toBe(14);
    const lista = await api.get('/api/publico/noticias?limite=20').expect(200);
    expect(lista.body.total).toBe(14);
    const buscar = await api
      .get('/api/publico/noticias?q=institucional&limite=20')
      .expect(200);
    expect(buscar.body.total).toBe(14);
    const detalle = await api
      .get('/api/publico/noticias/' + lista.body.elementos[0].slug)
      .expect(200);
    expect(detalle.body.resumen_breve).toBe('Resumen autorizado de prueba.');
    expect(detalle.body.autores[0].nombre_publico_autor).toBe(
      'Firma original de prueba',
    );
    expect(detalle.body.portada).toBeNull();
    const portada = await api.get('/api/publico/portada').expect(200);
    expect(JSON.stringify(portada.body)).toContain('Noticia institucional');
  });
  it('repite sin duplicar y rechaza otro manifiesto incluso con datos válidos', async () => {
    expect(await servicio.procesar(admin, lote, opciones)).toMatchObject({
      preparadas: 14,
      insertadas: 0,
      existentes: 14,
    });
    await expect(
      servicio.procesar(admin, lote, { ...opciones, digest: hash('otro') }),
    ).rejects.toThrow(/Valida nuevamente/);
    expect(await prisma.noticia.count()).toBe(14);
    const otro = await prisma.usuario.create({
      data: {
        nombre_usuario: 'Otro administrador sintético',
        activo: true,
        id_rol: (
          await prisma.rol.findUniqueOrThrow({
            where: { codigo: 'superadmin' },
          })
        ).id_rol,
      },
    });
    expect(
      await servicio.procesar(otro.id_usuario, lote, opciones),
    ).toMatchObject({
      existentes: 14,
      insertadas: 0,
      responsable: 'Administrador sintético',
    });
    expect(
      await prisma.noticia.count({ where: { id_usuario_editor: admin } }),
    ).toBe(14);
  });
  it('mantiene el límite ordinario y no hace visible una versión sin revisión ni excepción', async () => {
    const rol = await prisma.rol.findUniqueOrThrow({
      where: { codigo: 'editor' },
    });
    await prisma.usuario.create({
      data: {
        id_usuario: editor,
        id_rol: rol.id_rol,
        nombre_usuario: 'Editor ordinario sintético',
        correo: identidad.correo,
        activo: true,
        identidades: {
          create: {
            emisor: identidad.emisor,
            sujeto: identidad.sujeto,
            conexion: identidad.conexion,
          },
        },
      },
    });
    await app
      .get(AccesoService)
      .registrarSesion(identidad.emisor, identidad.sujeto, tokenEditor);
    const api = request(app.getHttpServer());
    await api
      .post('/api/administracion/importacion-institucional/validar')
      .set('x-cuenta', 'editor')
      .send({ manifiesto: lote })
      .expect(403);
    await api
      .post('/api/administracion/importacion-institucional/importar')
      .set('x-cuenta', 'editor')
      .send({ manifiesto: lote, ...opciones })
      .expect(403);
    const listadoEditor = await api
      .get('/api/noticias/mis-temas')
      .set('x-cuenta', 'editor')
      .expect(200);
    expect(listadoEditor.body.total).toBe(0);
    const resultado = await cargarContenido(
      prisma,
      manifiesto('normal', 7),
      editor,
      true,
    );
    expect(resultado.insertadas).toBe(5);
    expect(resultado.pendientes).toHaveLength(2);
    const borrador = await prisma.noticia.findFirstOrThrow({
      where: { estado_publicacion: 'sin_publicar' },
      include: { versiones: true },
    });
    // Incluso un estado inconsistente sin autorización no habilita la lectura pública.
    await prisma.versionNoticia.update({
      where: { id_version_noticia: borrador.versiones[0].id_version_noticia },
      data: { estado_trabajo: 'cerrada' },
    });
    await prisma.noticia.update({
      where: { id_noticia: borrador.id_noticia },
      data: {
        estado_publicacion: 'publicada',
        id_version_publica: borrador.versiones[0].id_version_noticia,
        publicada_en: new Date(),
      },
    });
    await request(app.getHttpServer())
      .get('/api/publico/noticias/' + borrador.slug)
      .expect(404);
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/publico/noticias?q=normal')
          .expect(200)
      ).body.total,
    ).toBe(0);
  });
});
