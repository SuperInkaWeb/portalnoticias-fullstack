import {
  BadGatewayException,
  BadRequestException,
  INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import 'express-openid-connect';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { NoticiasModule } from '../src/noticias/noticias.module';
import { YoutubeService } from '../src/noticias/youtube.service';
import { normalizarYoutube } from '../src/noticias/youtube';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';

const conPostgres =
  process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;
type Noticia = {
  id_noticia: string;
  versiones: {
    id_version_noticia: string;
    formato: string;
    cuerpo_html: string | null;
    fuentes: string | null;
    autores: { nombre_publico_autor: string }[];
    usos_multimedia: {
      funcion: string;
      recurso: { proveedor: string; identificador_externo: string };
    }[];
  }[];
};
type Validacion = {
  contenido_valido: boolean;
  errores: { codigo: string; campo: string }[];
};

conPostgres('Día 13 - cuatro formatos persistidos y validados', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let firma: string;
  const usuarios = [randomUUID(), randomUUID()];
  const seccion = randomUUID();
  const categoria = randomUUID();
  const etiqueta = randomUUID();
  const imagenes = [randomUUID(), randomUUID()];
  const videoUrl = 'https://youtu.be/AbCdEfGhI01';
  const verificar = jest.fn((url: string) =>
    Promise.resolve({
      ...normalizarYoutube(url),
      autor: 'Canal de prueba',
      verificado_en: new Date().toISOString(),
    }),
  );
  const api = () => request(app.getHttpServer());
  const crear = async (formato: string, token = 'editor'): Promise<Noticia> => {
    const respuesta = await api()
      .post('/api/noticias/borradores')
      .set('x-cuenta-prueba', token)
      .send({ titulo: `Ejemplo ${formato} ${randomUUID()}`, formato })
      .expect(201);
    return respuesta.body as Noticia;
  };
  const patch = (n: Noticia, datos: object, token = 'editor') =>
    api()
      .patch(`/api/noticias/${n.id_noticia}/borrador`)
      .set('x-cuenta-prueba', token)
      .send(datos);
  const validar = async (n: Noticia): Promise<Validacion> =>
    (
      await api()
        .get(`/api/noticias/${n.id_noticia}/validacion-contenido`)
        .set('x-cuenta-prueba', 'editor')
        .expect(200)
    ).body as Validacion;
  const comunes = () => ({
    resumen_breve: 'Resumen del ejemplo',
    id_seccion: seccion,
    id_categoria: categoria,
    id_firmas_autoras: [firma],
  });
  const uso = (indice: number, funcion = 'portada', orden?: number) => ({
    id_recurso_multimedia: imagenes[indice],
    funcion,
    orden,
    texto_alternativo: `Imagen ${indice}`,
    credito: 'Crédito editorial del ejemplo',
  });
  const asociar = (n: Noticia, usos: object[]) =>
    api()
      .put(
        `/api/noticias/${n.id_noticia}/versiones/${n.versiones[0].id_version_noticia}/imagenes`,
      )
      .set('x-cuenta-prueba', 'editor')
      .send({ imagenes: usos });
  const limpiar = async () => {
    const propias = { id_usuario_editor: { in: usuarios } };
    await prisma.noticia.updateMany({
      where: propias,
      data: { id_version_publica: null },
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
    await prisma.eventoHistorial.deleteMany({
      where: { id_usuario_actor: { in: usuarios } },
    });
    await prisma.versionNoticia.deleteMany({ where: { noticia: propias } });
    await prisma.noticia.deleteMany({ where: propias });
    await prisma.recursoMultimedia.deleteMany({
      where: { id_usuario_registrador: { in: usuarios }, proveedor: 'youtube' },
    });
  };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [NoticiasModule] })
      .overrideProvider(YoutubeService)
      .useValue({ verificar })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: (_emisor: string, _sujeto: string, token: string) => ({
          id_usuario: token === 'otro' ? usuarios[1] : usuarios[0],
          nombre: 'Prueba formatos',
          rol: token === 'otro' ? 'editor' : token,
        }),
      })
      .compile();
    prisma = modulo.get(PrismaService);
    await prisma.etiqueta.create({
      data: {
        id_etiqueta: etiqueta,
        nombre_etiqueta: 'Prueba día 13 ' + etiqueta,
        nombre_normalizado_etiqueta: 'prueba dia 13 ' + etiqueta,
      },
    });
    const rol = await prisma.rol.findUniqueOrThrow({
      where: { codigo: 'editor' },
    });
    await prisma.usuario.createMany({
      data: usuarios.map((id_usuario) => ({
        id_usuario,
        id_rol: rol.id_rol,
        nombre_usuario: 'Prueba día 13',
        activo: true,
      })),
    });
    await prisma.seccion.create({
      data: {
        id_seccion: seccion,
        nombre_seccion: 'Prueba día 13 ' + seccion,
        orden: 999,
      },
    });
    await prisma.categoria.create({
      data: {
        id_categoria: categoria,
        id_seccion: seccion,
        nombre_categoria: 'Prueba formatos',
        orden: 999,
      },
    });
    await prisma.recursoMultimedia.createMany({
      data: imagenes.map((id_recurso_multimedia) => ({
        id_recurso_multimedia,
        id_usuario_registrador: usuarios[0],
        tipo: 'imagen',
        proveedor: 'cloudinary',
        espacio_proveedor: 'fixture-dia13',
        identificador_externo: randomUUID(),
        ubicacion:
          'https://res.cloudinary.com/fixture-dia13/image/upload/' +
          id_recurso_multimedia +
          '.png',
        formato: 'png',
        tamano_bytes: 20000,
        ancho_px: 1200,
        alto_px: 675,
      })),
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
    const respuesta = await api()
      .post('/api/noticias/firmas')
      .set('x-cuenta-prueba', 'editor')
      .send({
        nombre_publico_firma: 'Autora de prueba',
        biografia: 'Biografía de prueba',
      })
      .expect(201);
    firma = (respuesta.body as { id_firma_editorial: string })
      .id_firma_editorial;
  });
  beforeEach(async () => {
    await limpiar();
    jest.clearAllMocks();
    await prisma.etiqueta.update({
      where: { id_etiqueta: etiqueta },
      data: { activo: true },
    });
    await prisma.firmaEditorial.update({
      where: { id_firma_editorial: firma },
      data: { activo: true, nombre_publico_firma: 'Autora de prueba' },
    });
  });
  afterAll(async () => {
    try {
      await limpiar();
      await prisma.firmaEditorial.deleteMany({
        where: { id_firma_editorial: firma },
      });
      await prisma.recursoMultimedia.deleteMany({
        where: { id_recurso_multimedia: { in: imagenes } },
      });
      await prisma.categoria.delete({ where: { id_categoria: categoria } });
      await prisma.etiqueta.delete({ where: { id_etiqueta: etiqueta } });
      await prisma.seccion.delete({ where: { id_seccion: seccion } });
      await prisma.usuario.deleteMany({
        where: { id_usuario: { in: usuarios } },
      });
    } finally {
      await app.close();
    }
  });

  it('crea, guarda y recupera un ejemplo completo de nota, vídeo, galería y columna por API', async () => {
    for (const formato of ['nota', 'video', 'galeria', 'columna']) {
      const noticia = await crear(formato);
      await patch(noticia, {
        ...comunes(),
        cuerpo_html: ['nota', 'columna'].includes(formato)
          ? '<h2>Contexto</h2><p>Texto editorial del ejemplo.</p>'
          : null,
        fuentes: 'Fuente del ejemplo',
        ...(formato === 'video' ? { video_youtube_url: videoUrl } : {}),
      }).expect(200);
      if (formato === 'video') await asociar(noticia, [uso(0)]).expect(200);
      if (formato === 'galeria')
        await asociar(noticia, [
          uso(0),
          uso(0, 'galeria', 1),
          uso(1, 'galeria', 2),
        ]).expect(200);
      const respuesta = await api()
        .get(`/api/noticias/${noticia.id_noticia}`)
        .set('x-cuenta-prueba', 'editor')
        .expect(200);
      const version = (respuesta.body as Noticia).versiones[0];
      expect(version.formato).toBe(formato);
      expect(version.fuentes).toBe('Fuente del ejemplo');
      expect(version.autores[0].nombre_publico_autor).toBe('Autora de prueba');
      expect(await validar(noticia)).toMatchObject({
        contenido_valido: true,
        errores: [],
      });
      if (formato === 'video') {
        const principal = version.usos_multimedia.find(
          (u) => u.funcion === 'video_principal',
        );
        expect(principal?.recurso).toMatchObject({
          proveedor: 'youtube',
          identificador_externo: 'AbCdEfGhI01',
        });
      }
      expect(
        await prisma.versionNoticia.findUnique({
          where: {
            id_version_noticia: noticia.versiones[0].id_version_noticia,
          },
        }),
      ).not.toBeNull();
    }
  });

  it.each(['nota', 'video', 'galeria', 'columna'])(
    'conserva borradores %s incompletos e informa sus campos faltantes sin cambiar estado',
    async (formato) => {
      const noticia = await crear(formato);
      const resultado = await validar(noticia);
      expect(resultado.contenido_valido).toBe(false);
      expect(resultado.errores.map((e) => e.codigo)).toEqual(
        expect.arrayContaining([
          'RESUMEN_REQUERIDO',
          'CLASIFICACION_REQUERIDA',
          'AUTORIA_REQUERIDA',
        ]),
      );
      if (['nota', 'columna'].includes(formato))
        expect(resultado.errores.map((e) => e.codigo)).toContain(
          'CUERPO_REQUERIDO',
        );
      if (formato === 'video')
        expect(resultado.errores.map((e) => e.codigo)).toContain(
          'VIDEO_REQUERIDO',
        );
      if (formato === 'galeria')
        expect(resultado.errores.map((e) => e.codigo)).toContain(
          'GALERIA_INCOMPLETA',
        );
      expect(
        (
          await prisma.versionNoticia.findUniqueOrThrow({
            where: {
              id_version_noticia: noticia.versiones[0].id_version_noticia,
            },
          })
        ).estado_trabajo,
      ).toBe('borrador');
    },
  );

  it('sanea HTML antes de persistir, valida cuerpo vacío y permite limpiar campos opcionales', async () => {
    const noticia = await crear('nota');
    const respuesta = await patch(noticia, {
      ...comunes(),
      cuerpo_html:
        '<script>alert(1)</script><p onclick="alert(2)" style="color:red"><strong>Texto</strong></p>',
      fuentes: '  Fuente  ',
    }).expect(200);
    expect((respuesta.body as Noticia).versiones[0]).toMatchObject({
      cuerpo_html: '<p><strong>Texto</strong></p>',
      fuentes: 'Fuente',
    });
    await patch(noticia, {
      cuerpo_html: '<p>&nbsp;<br></p>',
      fuentes: null,
    }).expect(200);
    expect((await validar(noticia)).errores.map((e) => e.codigo)).toContain(
      'CUERPO_REQUERIDO',
    );
    await patch(noticia, { cuerpo_html: null }).expect(200);
  });

  it('normaliza y reutiliza la referencia de YouTube y permite desvincularla sin borrar el recurso', async () => {
    const a = await crear('video');
    const b = await crear('video', 'otro');
    await patch(a, { video_youtube_url: videoUrl }).expect(200);
    await patch(
      b,
      { video_youtube_url: 'https://www.youtube.com/watch?v=AbCdEfGhI01&t=12' },
      'otro',
    ).expect(200);
    expect(
      await prisma.recursoMultimedia.count({
        where: { proveedor: 'youtube', identificador_externo: 'AbCdEfGhI01' },
      }),
    ).toBe(1);
    await patch(a, { video_youtube_url: null }).expect(200);
    expect((await validar(a)).errores.map((e) => e.codigo)).toContain(
      'VIDEO_REQUERIDO',
    );
    expect(
      await prisma.recursoMultimedia.count({
        where: { proveedor: 'youtube', identificador_externo: 'AbCdEfGhI01' },
      }),
    ).toBe(1);
  });

  it('no guarda referencias inválidas, vídeos no disponibles ni errores del proveedor', async () => {
    const noticia = await crear('video');
    for (const url of [
      'http://www.youtube.com/watch?v=AbCdEfGhI01',
      'https://evil.example/watch?v=AbCdEfGhI01',
      'https://www.youtube.com/playlist?list=1',
      '',
      'abc',
    ])
      await patch(noticia, { video_youtube_url: url }).expect(400);
    verificar.mockRejectedValueOnce(new BadRequestException('No disponible'));
    await patch(noticia, { video_youtube_url: videoUrl }).expect(400);
    verificar.mockRejectedValueOnce(
      new BadGatewayException('Proveedor no disponible'),
    );
    await patch(noticia, { video_youtube_url: videoUrl }).expect(502);
    expect(
      await prisma.usoRecursoVersion.count({
        where: { id_version_noticia: noticia.versiones[0].id_version_noticia },
      }),
    ).toBe(0);
  });

  it('vuelve a comprobar la disponibilidad al validar el contenido', async () => {
    const noticia = await crear('video');
    await patch(noticia, { ...comunes(), video_youtube_url: videoUrl }).expect(
      200,
    );
    await asociar(noticia, [uso(0)]).expect(200);
    verificar.mockRejectedValueOnce(new BadRequestException('Vídeo retirado'));
    expect((await validar(noticia)).errores.map((e) => e.codigo)).toContain(
      'VIDEO_NO_DISPONIBLE',
    );
    verificar.mockRejectedValueOnce(new BadGatewayException('Sin conexión'));
    expect((await validar(noticia)).errores.map((e) => e.codigo)).toContain(
      'VIDEO_NO_VERIFICABLE',
    );
  });

  it('valida una galería incompleta y después completa con portada de su selección', async () => {
    const noticia = await crear('galeria');
    await patch(noticia, comunes()).expect(200);
    await asociar(noticia, [uso(0, 'galeria', 1)]).expect(200);
    expect((await validar(noticia)).errores.map((e) => e.codigo)).toEqual(
      expect.arrayContaining(['GALERIA_INCOMPLETA', 'PORTADA_REQUERIDA']),
    );
    await asociar(noticia, [
      uso(0),
      uso(1, 'galeria', 1),
      uso(0, 'galeria', 2),
    ]).expect(200);
    expect(await validar(noticia)).toMatchObject({ contenido_valido: true });
  });

  it('conserva cuerpo, firmas, imágenes y vídeo aprovechable al cambiar el formato de un borrador', async () => {
    const noticia = await crear('video');
    await patch(noticia, {
      ...comunes(),
      video_youtube_url: videoUrl,
      cuerpo_html: '<p>Texto aprovechable.</p>',
    }).expect(200);
    await asociar(noticia, [uso(0)]).expect(200);
    const respuesta = await patch(noticia, {
      formato: 'nota',
      cuerpo_html: '<p>Texto actualizado.</p>',
    }).expect(200);
    const version = (respuesta.body as Noticia).versiones[0];
    expect(version.cuerpo_html).toBe('<p>Texto actualizado.</p>');
    expect(version.autores).toHaveLength(1);
    expect(
      version.usos_multimedia
        .filter((u) => u.recurso.proveedor === 'youtube')
        .map((u) => u.funcion),
    ).toEqual(['contenido']);
    expect(await validar(noticia)).toMatchObject({ contenido_valido: true });
  });

  it('guarda inserciones complementarias seguras y exige identificar las imágenes del cuerpo', async () => {
    const noticia = await crear('nota');
    const recurso = await prisma.recursoMultimedia.findUniqueOrThrow({
      where: { id_recurso_multimedia: imagenes[0] },
    });
    const cuerpo = `<p>Texto.</p><iframe src="https://www.youtube.com/embed/AbCdEfGhI01"></iframe><img src="${recurso.ubicacion}" alt="Escena" data-recurso-id="${imagenes[0]}">`;
    await patch(noticia, { ...comunes(), cuerpo_html: cuerpo }).expect(200);
    expect((await validar(noticia)).errores.map((e) => e.codigo)).toContain(
      'IMAGEN_NO_ASOCIADA',
    );
    await asociar(noticia, [uso(0), uso(0, 'contenido')]).expect(200);
    expect(await validar(noticia)).toMatchObject({ contenido_valido: true });
  });

  it('conserva la firma por versión aunque cambie su nombre en el catálogo', async () => {
    const noticia = await crear('columna');
    await patch(noticia, {
      ...comunes(),
      cuerpo_html: '<p>Opinión.</p>',
    }).expect(200);
    await prisma.firmaEditorial.update({
      where: { id_firma_editorial: firma },
      data: { nombre_publico_firma: 'Nombre posterior' },
    });
    const respuesta = await api()
      .get(`/api/noticias/${noticia.id_noticia}`)
      .set('x-cuenta-prueba', 'editor')
      .expect(200);
    expect(
      (respuesta.body as Noticia).versiones[0].autores[0].nombre_publico_autor,
    ).toBe('Autora de prueba');
  });

  it('guarda etiquetas por versión, rechaza inactivas y permite retirar la selección', async () => {
    const noticia = await crear('nota');
    await patch(noticia, { id_etiquetas: [etiqueta] }).expect(200);
    expect(
      await prisma.versionEtiqueta.count({
        where: { id_version_noticia: noticia.versiones[0].id_version_noticia },
      }),
    ).toBe(1);
    await patch(noticia, { id_etiquetas: [etiqueta, etiqueta] }).expect(400);
    await prisma.etiqueta.update({
      where: { id_etiqueta: etiqueta },
      data: { activo: false },
    });
    await patch(noticia, { id_etiquetas: [etiqueta] }).expect(400);
    await patch(noticia, { id_etiquetas: [] }).expect(200);
    expect(
      await prisma.versionEtiqueta.count({
        where: { id_version_noticia: noticia.versiones[0].id_version_noticia },
      }),
    ).toBe(0);
  });

  it('protege los permisos, la propiedad y los formatos de creación', async () => {
    const noticia = await crear('nota');
    await api()
      .get(`/api/noticias/${noticia.id_noticia}/validacion-contenido`)
      .expect(401);
    await api().get('/api/noticias/firmas').expect(401);
    for (const rol of ['supervisor', 'superadmin']) {
      await patch(noticia, { cuerpo_html: '<p>Ajeno</p>' }, rol).expect(403);
      await api()
        .get(`/api/noticias/${noticia.id_noticia}/validacion-contenido`)
        .set('x-cuenta-prueba', rol)
        .expect(403);
    }
    await patch(noticia, { video_youtube_url: videoUrl }, 'otro').expect(404);
    expect(verificar).not.toHaveBeenCalled();
    for (const formato of ['audio', '', null])
      await api()
        .post('/api/noticias/borradores')
        .set('x-cuenta-prueba', 'editor')
        .send({ titulo: 'Inválido', formato })
        .expect(400);
    await patch(noticia, { cuerpo_html: 42 }).expect(400);
    await patch(noticia, { fuentes: [] }).expect(400);
  });

  it('mantiene bloqueados los cambios de formato en devueltas y publicaciones', async () => {
    const noticia = await crear('nota');
    await prisma.versionNoticia.update({
      where: { id_version_noticia: noticia.versiones[0].id_version_noticia },
      data: { estado_trabajo: 'devuelta' },
    });
    await patch(noticia, {
      formato: 'video',
      video_youtube_url: videoUrl,
    }).expect(409);
    await patch(noticia, {
      cuerpo_html: '<p>Corrección permitida.</p>',
    }).expect(200);
    await prisma.noticia.update({
      where: { id_noticia: noticia.id_noticia },
      data: { id_version_publica: noticia.versiones[0].id_version_noticia },
    });
    await patch(noticia, { cuerpo_html: '<p>No permitido.</p>' }).expect(409);
  });
});
