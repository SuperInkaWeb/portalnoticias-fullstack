import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import sharp from 'sharp';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';
import { CloudinaryService } from '../src/multimedia/cloudinary.service';
import { ArchivoBannerService } from '../src/publicidad/archivo-banner.service';
import { PublicidadModule } from '../src/publicidad/publicidad.module';
import { PublicidadService } from '../src/publicidad/publicidad.service';

const ejecutar =
  process.env.PRUEBAS_BLOQUE03 === '1' ? describe : describe.skip;
ejecutar('Bloque 03 · campañas publicitarias en PostgreSQL aislado', () => {
  let app: INestApplication<App>,
    prisma: PrismaService,
    servicio: PublicidadService;
  let png: Buffer, jpg: Buffer, webp: Buffer;
  const actores = {
    editor: randomUUID(),
    supervisor: randomUUID(),
    superadmin: randomUUID(),
  };
  const archivos = {
    subir: jest.fn().mockResolvedValue(undefined),
    descargar: jest.fn(async () => png),
    limpiar: jest.fn().mockResolvedValue(undefined),
  };
  const ruta = '/api/administracion/publicidad';
  const publica = '/api/publico/publicidad';
  const datos = {
    nombre_banner: 'Campaña simulada',
    ubicacion: 'superior',
    texto_alternativo: 'Ilustración de prueba',
    destino_url: 'https://publicidad.invalid/campana',
    inicio_en: '2026-12-15T08:00:00-05:00',
    fin_en: '2026-12-15T09:00:00-05:00',
    activo: 'true',
  };
  const api = () => request(app.getHttpServer());
  const crear = (
    extra: Record<string, string> = {},
    buffer = png,
    filename = 'banner.png',
    contentType = 'image/png',
  ) =>
    api()
      .post(ruta + '/banners')
      .set('x-rol', 'superadmin')
      .field({ ...datos, ...extra })
      .attach('archivo', buffer, { filename, contentType });

  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? '');
    if (
      url.hostname !== '127.0.0.1' ||
      url.pathname !== '/portal_bloque03_qa' ||
      [...url.searchParams].some(
        ([clave, valor]) => clave !== 'schema' || valor !== 'public',
      )
    )
      throw new Error(
        'Esta suite solo se ejecuta en portal_bloque03_qa de PostgreSQL local aislado.',
      );
    const modulo = await Test.createTestingModule({
      imports: [PublicidadModule],
    })
      .overrideProvider(CloudinaryService)
      .useValue({})
      .overrideProvider(ArchivoBannerService)
      .useValue(archivos)
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (
          _iss: string,
          _sub: string,
          rol: keyof typeof actores,
        ) => ({ id_usuario: actores[rol], rol, nombre: 'Prueba publicidad' }),
      })
      .compile();
    prisma = modulo.get(PrismaService);
    servicio = modulo.get(PublicidadService);
    for (const [codigo, id_usuario] of Object.entries(actores)) {
      const rol = await prisma.rol.findUniqueOrThrow({ where: { codigo } });
      await prisma.usuario.create({
        data: {
          id_usuario,
          id_rol: rol.id_rol,
          nombre_usuario: 'Prueba publicidad',
          activo: true,
        },
      });
    }
    const pixel = () =>
      sharp({
        create: { width: 970, height: 250, channels: 3, background: '#235578' },
      });
    png = await pixel().png().toBuffer();
    jpg = await pixel().jpeg().toBuffer();
    webp = await pixel().webp().toBuffer();
    app = modulo.createNestApplication();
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

  async function limpiar() {
    await prisma.bannerPublicitario.deleteMany({
      where: { id_usuario_actualizador: actores.superadmin },
    });
    await prisma.espacioPublicitario.deleteMany();
    await prisma.limpiezaBanner.deleteMany();
    await prisma.eventoHistorial.deleteMany({
      where: { id_usuario_actor: actores.superadmin },
    });
  }
  beforeEach(async () => {
    await limpiar();
    jest.clearAllMocks();
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      await limpiar();
      await prisma.usuario.deleteMany({
        where: { id_usuario: { in: Object.values(actores) } },
      });
    } finally {
      await app?.close();
    }
  });

  it('limita toda la administración al Superadmin y permite lectura pública vacía', async () => {
    await api().get(ruta).expect(401);
    for (const rol of ['editor', 'supervisor']) {
      await api().get(ruta).set('x-rol', rol).expect(403);
      await api()
        .post(ruta + '/banners')
        .set('x-rol', rol)
        .expect(403);
      await api()
        .put(ruta + '/espacios/superior')
        .set('x-rol', rol)
        .send({ modalidad: 'adsense' })
        .expect(403);
    }
    const r = await api()
      .get(publica)
      .expect('Cache-Control', 'no-store')
      .expect(200);
    expect(r.body.anuncios).toEqual([]);
    const lista = await api().get(ruta).set('x-rol', 'superadmin').expect(200);
    expect(
      lista.body.espacios.map((e: { modalidad: string }) => e.modalidad),
    ).toEqual(['propia', 'propia', 'propia']);
  });

  it('fija UTC en conexiones paralelas y conserva el instante de horarios Lima', async () => {
    const zonas = await Promise.all(Array.from({ length: 4 }, () => prisma.$transaction(async tx => {
      const filas = await tx.$queryRawUnsafe<{ zona: string }[]>("SELECT current_setting('TimeZone') AS zona");
      return filas[0].zona;
    })));
    expect(zonas).toEqual(['UTC', 'UTC', 'UTC', 'UTC']);
    await crear().expect(201);
    const filas = await prisma.$queryRawUnsafe<{ instante: string }[]>("SELECT to_char(inicio_en AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS instante FROM banner_publicitario LIMIT 1");
    expect(filas[0].instante).toBe('2026-12-15 13:00:00');
  });

  it.each(['jpg', 'jpeg', 'png', 'webp'])(
    'acepta %s y conserva bytes originales fuera de la biblioteca editorial',
    async (ext) => {
      const tipo = ext === 'jpg' ? 'jpeg' : ext;
      const originales = { jpeg: jpg, png, webp };
      const archivo = originales[tipo as keyof typeof originales];
      const { body } = await crear(
        {},
        archivo,
        'BANNER.' + ext.toUpperCase(),
        'image/' + tipo,
      ).expect(201);
      expect(archivos.subir).toHaveBeenCalledWith(
        expect.stringMatching(/^portal-noticias\/publicidad\//),
        expect.objectContaining({ buffer: archivo }),
      );
      const b = await prisma.bannerPublicitario.findUniqueOrThrow({
        where: { id_banner_publicitario: body.id },
      });
      expect(b.tamano_bytes).toBe(archivo.length);
      expect(
        await prisma.recursoMultimedia.count({
          where: { id_usuario_registrador: actores.superadmin },
        }),
      ).toBe(0);
    },
  );

  it('rechaza peso excesivo, formatos falsos, enlaces inseguros y fechas inválidas antes de subir', async () => {
    await crear({}, Buffer.alloc(2_000_001)).expect(413);
    await crear({}, jpg, 'falso.png', 'image/png').expect(400);
    await crear({}, png, 'falso.gif', 'image/gif').expect(400);
    await crear({}, Buffer.from('Archivo corrupto')).expect(400);
    await crear({ destino_url: 'javascript:alert(1)' }).expect(400);
    await crear({ fin_en: datos.inicio_en }).expect(400);
    expect(archivos.subir).not.toHaveBeenCalled();
  });

  it('evita cruces activos concurrentes y admite campañas consecutivas o en otro espacio', async () => {
    const paralelo = await Promise.all([crear(), crear()]);
    expect(paralelo.map((r) => r.status).sort()).toEqual([201, 409]);
    await crear({
      inicio_en: datos.fin_en,
      fin_en: '2026-12-15T10:00:00-05:00',
    }).expect(201);
    await crear({ ubicacion: 'lateral' }).expect(201);
    const { body } = await crear({ activo: 'false' }).expect(201);
    await api()
      .patch(ruta + '/banners/' + body.id + '/estado')
      .set('x-rol', 'superadmin')
      .send({ activo: true })
      .expect(409);
  });

  it('aplica inicio inclusivo y fin exclusivo en Lima; AdSense cede a la campaña propia', async () => {
    const id = (await crear().expect(201)).body.id;
    const configurar = (body: object) =>
      api()
        .put(ruta + '/espacios/superior')
        .set('x-rol', 'superadmin')
        .send(body);
    await configurar({ modalidad: 'adsense' }).expect(400);
    await configurar({
      modalidad: 'adsense',
      adsense_cliente: 'ca-pub-0000000000000001',
      adsense_unidad: '42',
    }).expect(200);
    const antes = await servicio.vigentes(new Date('2026-12-15T12:59:59.999Z'));
    expect(antes.anuncios[0]).toMatchObject({
      propio: null,
      adsense: { unidad: '42' },
    });
    const inicio = await servicio.vigentes(new Date('2026-12-15T13:00:00Z'));
    expect(inicio.anuncios[0]).toMatchObject({ propio: { id }, adsense: null });
    expect(JSON.stringify(inicio)).not.toContain('identificador_externo');
    const fin = await servicio.vigentes(new Date('2026-12-15T14:00:00Z'));
    expect(fin.anuncios[0]).toMatchObject({
      propio: null,
      adsense: { unidad: '42' },
    });
    await configurar({ modalidad: 'desactivada' }).expect(200);
    expect(
      (await servicio.vigentes(new Date('2026-12-15T13:30:00Z'))).anuncios,
    ).toEqual([]);
    const desactivada = await prisma.espacioPublicitario.findUniqueOrThrow({ where: { ubicacion: 'superior' } });
    expect(desactivada).toMatchObject({ modalidad: 'desactivada', adsense_cliente: null, adsense_unidad: null });
    await configurar({ modalidad: 'propia' }).expect(200);
    expect((await servicio.vigentes(new Date('2026-12-15T13:30:00Z'))).anuncios[0]).toMatchObject({ propio: { id }, adsense: null });
    await configurar({ modalidad: 'propia', ubicacion: 'inferior' }).expect(400);
  });

  it('permite edición, vista previa privada y eliminación con confirmación, y concilia archivos sustituidos', async () => {
    const ahora = Date.now();
    const t = {
      inicio_en: new Date(ahora - 60_000).toISOString(),
      fin_en: new Date(ahora + 60_000).toISOString(),
    };
    const id = (await crear(t).expect(201)).body.id;
    await api()
      .get(publica + '/imagenes/' + id)
      .expect('Content-Type', /image\/png/)
      .expect(200);
    const actual = await prisma.bannerPublicitario.findUniqueOrThrow({
      where: { id_banner_publicitario: id },
    });
    await api()
      .patch(ruta + '/banners/' + id)
      .set('x-rol', 'superadmin')
      .field({
        ...datos,
        ...t,
        nombre_banner: 'Anuncio editado',
        actualizado_en: actual.actualizado_en.toISOString(),
        activo: 'false',
      })
      .attach('archivo', png, {
        filename: 'nuevo.png',
        contentType: 'image/png',
      })
      .expect(200);
    await api()
      .get(publica + '/imagenes/' + id)
      .expect(404);
    await api()
      .get(ruta + '/imagenes/' + id)
      .expect(401);
    await api()
      .get(ruta + '/imagenes/' + id)
      .set('x-rol', 'superadmin')
      .expect(200);
    await servicio.limpiarPendientes();
    expect(archivos.limpiar).toHaveBeenCalledWith(actual.identificador_externo);
    const borrar = (nombre_banner: string) =>
      api()
        .delete(ruta + '/banners/' + id)
        .set('x-rol', 'superadmin')
        .send({ nombre_banner });
    await borrar('nombre incorrecto').expect(400);
    await borrar('Anuncio editado').expect(200);
    await servicio.limpiarPendientes();
    expect(archivos.limpiar).toHaveBeenCalledTimes(2);
    expect(
      await prisma.bannerPublicitario.count({
        where: { id_banner_publicitario: id },
      }),
    ).toBe(0);
  });

  it('concilia una subida incierta al vencer el plazo sin exponerla como anuncio', async () => {
    archivos.subir.mockRejectedValueOnce(new Error('Proveedor simulado'));
    await crear().expect(500);
    expect(await prisma.bannerPublicitario.count()).toBe(0);
    await prisma.limpiezaBanner.updateMany({
      data: { intentar_desde: new Date(0) },
    });
    await servicio.limpiarPendientes();
    expect(archivos.limpiar).toHaveBeenCalledTimes(1);
    expect(await prisma.limpiezaBanner.count()).toBe(0);
  });
});
