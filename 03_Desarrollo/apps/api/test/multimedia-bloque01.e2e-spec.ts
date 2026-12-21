import { PublicoService } from '../src/publico/publico.service';
import { BadGatewayException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Request, Response, NextFunction } from 'express';
import 'express-openid-connect';
import { MultimediaModule } from '../src/multimedia/multimedia.module';
import { MultimediaService } from '../src/multimedia/multimedia.service';
import {
  CuotasService,
  DURACION_PERIODO,
} from '../src/multimedia/cuotas.service';
import { EntregaImagenService } from '../src/multimedia/entrega-imagen.service';
import { CloudinaryService } from '../src/multimedia/cloudinary.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { AccesoService } from '../src/acceso/acceso.service';
import { configurarApi } from '../src/configurar-api';
import { portadaCompatible } from '../src/multimedia/limites-multimedia';
const ejecutar =
  process.env.PRUEBAS_BLOQUE01 === '1' ? describe : describe.skip;
ejecutar('Bloque 01 — PostgreSQL aislado y proveedor simulado', () => {
  let app: INestApplication<App>,
    prisma: PrismaService,
    multimedia: MultimediaService,
    cuotas: CuotasService,
    entrega: EntregaImagenService;
  let editor: string,
    otro: string,
    admin: string,
    supervisor: string,
    supervisorAjeno: string,
    png: Buffer;
  const usuarios: string[] = [],
    noticias: string[] = [];
  const subir = jest.fn(async (buffer: Buffer, id: string) => {
    const m = await sharp(buffer).metadata();
    return {
      public_id: id,
      secure_url: `https://res.cloudinary.com/prueba/image/authenticated/${id}.png`,
      resource_type: 'image',
      type: 'authenticated',
      format: m.format,
      width: m.width,
      height: m.height,
      bytes: buffer.length,
    };
  });
  const destruir = jest.fn().mockResolvedValue(undefined);
  const descargar = jest.fn().mockImplementation(async () => png);
  const archivo = (buffer = png, mimetype = 'image/png') =>
    ({
      buffer,
      mimetype,
      originalname: 'imagen.' + mimetype.split('/')[1],
    }) as Express.Multer.File;
  const cargar = (id = editor, op: string = randomUUID()) =>
    multimedia.subir(id, archivo(), 'Autor de prueba', op);
  async function usuario(rol: string) {
    const r = await prisma.rol.findUniqueOrThrow({ where: { codigo: rol } });
    const u = await prisma.usuario.create({
      data: {
        id_rol: r.id_rol,
        nombre_usuario: `B01 ${rol} ${randomUUID()}`,
        activo: true,
      },
    });
    usuarios.push(u.id_usuario);
    return u.id_usuario;
  }
  async function asociar(recurso: string, estado = 'borrador') {
    const n = await prisma.noticia.create({
      data: { id_usuario_editor: editor, slug: `bloque01-${randomUUID()}` },
    });
    noticias.push(n.id_noticia);
    const v = await prisma.versionNoticia.create({
      data: {
        id_noticia: n.id_noticia,
        numero: 1,
        titulo: 'Noticia aislada',
        estado_trabajo: estado,
        usos_multimedia: {
          create: { id_recurso_multimedia: recurso, funcion: 'portada' },
        },
      },
    });
    return { n, v };
  }
  async function vencerOperaciones() {
    await prisma.operacionMultimedia.updateMany({
      where: {
        id_usuario: editor,
        estado: { in: ['reservada', 'limpieza_pendiente', 'eliminando'] },
      },
      data: { vence_en: new Date(0) },
    });
  }
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? '');
    if (
      url.hostname !== '127.0.0.1' ||
      url.port !== '55433' ||
      ![
        '/portal_bloque01',
        '/portal_bloque01_final',
        '/portal_bloque01_entrega',
        '/portal_bloque01_qa',
      ].includes(url.pathname)
    )
      throw new Error(
        'Las pruebas requieren exclusivamente la base aislada portal_bloque01:55433.',
      );
    const modulo = await Test.createTestingModule({
      imports: [MultimediaModule],
    })
      .overrideProvider(CloudinaryService)
      .useValue({
        espacio: 'prueba',
        subirImagen: subir,
        eliminarCargaReciente: destruir,
        descargarImagen: descargar,
        consultarUso: jest.fn(async () => ({ datos: null, desactualizado: true })),
      })
      .overrideProvider(AccesoService)
      .useValue({
        consultarCuenta: async (_iss: string, sub: string) => {
          const u = await prisma.usuario.findUniqueOrThrow({
            where: { id_usuario: sub },
            include: { rol: true },
          });
          return {
            id_usuario: sub,
            rol: u.rol.codigo,
            nombre: u.nombre_usuario,
          };
        },
      })
      .compile();
    prisma = modulo.get(PrismaService);
    cuotas = modulo.get(CuotasService);
    multimedia = modulo.get(MultimediaService);
    entrega = modulo.get(EntregaImagenService);
    png = await sharp({
      create: { width: 1280, height: 720, channels: 3, background: '#456789' },
    })
      .png()
      .toBuffer();
    app = modulo.createNestApplication();
    app.useLogger(false);
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const id = req.header('x-bloque01');
      if (id)
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: 'simulado',
            idTokenClaims: { iss: 'https://aislado.invalid/', sub: id },
          },
        });
      next();
    });
    configurarApi(app);
    await app.init();
  });
  beforeEach(async () => {
    jest.clearAllMocks();
    destruir.mockResolvedValue(undefined);
    editor = await usuario('editor');
    otro = await usuario('editor');
    admin = await usuario('superadmin');
    supervisor = await usuario('supervisor');
    supervisorAjeno = await usuario('supervisor');
    await prisma.usuario.update({
      where: { id_usuario: editor },
      data: { id_supervisor: supervisor },
    });
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.eventoHistorial.deleteMany({
      where: { id_usuario_actor: { in: usuarios } },
    });
    await prisma.noticia.updateMany({
      where: { id_noticia: { in: noticias } },
      data: { id_version_publica: null },
    });
    await prisma.revisionEditorial.deleteMany({
      where: { version: { id_noticia: { in: noticias } } },
    });
    await prisma.usoRecursoVersion.deleteMany({
      where: { version: { id_noticia: { in: noticias } } },
    });
    await prisma.versionNoticia.deleteMany({
      where: { id_noticia: { in: noticias } },
    });
    await prisma.noticia.deleteMany({
      where: { id_noticia: { in: noticias } },
    });
    await prisma.operacionMultimedia.deleteMany({
      where: { id_usuario: { in: usuarios } },
    });
    await prisma.periodoMultimedia.deleteMany({
      where: { id_usuario: { in: usuarios } },
    });
    await prisma.cuotaMultimedia.deleteMany({
      where: { id_usuario: { in: usuarios } },
    });
    await prisma.recursoMultimedia.deleteMany({
      where: { id_usuario_registrador: { in: usuarios } },
    });
    await prisma.usuario.updateMany({
      where: { id_usuario: { in: usuarios } },
      data: { id_supervisor: null },
    });
    await prisma.usuario.deleteMany({
      where: { id_usuario: { in: usuarios } },
    });
    await app.close();
  });
  it('01 cuota predeterminada idempotente, sin cargar imágenes históricas al periodo', async () => {
    await prisma.recursoMultimedia.create({
      data: {
        id_usuario_registrador: editor,
        tipo: 'imagen',
        proveedor: 'cloudinary',
        espacio_proveedor: 'prueba',
        identificador_externo: randomUUID(),
        ubicacion: 'https://res.cloudinary.com/prueba/a.png',
        tamano_bytes: 50,
      },
    });
    expect(
      await prisma.cuotaMultimedia.findUnique({
        where: { id_usuario: editor },
      }),
    ).not.toBeNull();
    const a = await cuotas.resumen(editor);
    await cuotas.resumen(editor);
    expect(a).toMatchObject({
      limite_bytes: 100000000,
      consumo_bytes: 0,
      almacenamiento_bytes: 50,
      cantidad_imagenes: 1,
    });
    expect(
      await prisma.cuotaMultimedia.count({ where: { id_usuario: editor } }),
    ).toBe(1);
  });
  it('02 Superadmin modifica y audita sin reiniciar el periodo', async () => {
    const u = await prisma.usuario.findUniqueOrThrow({
      where: { id_usuario: editor },
    });
    const a = await cuotas.resumen(editor);
    const b = await cuotas.modificar(
      admin,
      editor,
      200000000,
      u.nombre_usuario,
    );
    expect(b.inicio).toEqual(a.inicio);
    expect(b.limite_bytes).toBe(200000000);
    expect(
      await prisma.eventoHistorial.count({
        where: {
          id_usuario_actor: admin,
          accion: 'cuota_multimedia_modificada',
        },
      }),
    ).toBe(1);
  });
  it('03 rechaza configuración por Editor y consulta administrativa ajena', async () => {
    await request(app.getHttpServer())
      .patch(`/api/administracion/almacenamiento/${editor}/cuota`)
      .set('x-bloque01', editor)
      .send({ limite_bytes: 1, confirmacion_nombre: 'x' })
      .expect(403);
    await request(app.getHttpServer()).get('/api/administracion/almacenamiento/cloudinary').set('x-bloque01', editor).expect(403);
    const uso = await request(app.getHttpServer()).get('/api/administracion/almacenamiento/cloudinary').set('x-bloque01', admin).expect(200);
    expect(uso.body).toEqual({ datos: null, desactualizado: true });
    await request(app.getHttpServer())
      .get('/api/administracion/almacenamiento')
      .set('x-bloque01', editor)
      .expect(403);
  });
  it('04 consultas individual y administrativa con paginación', async () => {
    const r = await request(app.getHttpServer())
      .get('/api/multimedia/almacenamiento')
      .set('x-bloque01', editor)
      .expect(200);
    expect(r.body.id_usuario).toBe(editor);
    const a = await request(app.getHttpServer())
      .get('/api/administracion/almacenamiento?pagina=1')
      .set('x-bloque01', admin)
      .expect(200);
    expect(a.body.elementos.length).toBeLessThanOrEqual(20);
    expect(a.body.totales).toHaveProperty('almacenamiento_bytes');
  });
  it('los totales administrativos son globales aunque se filtre un único Editor', async () => {
    await cargar();
    await cargar(otro);
    const u = await prisma.usuario.findUniqueOrThrow({
      where: { id_usuario: editor },
    });
    const r = await cuotas.administrar(u.nombre_usuario);
    expect(r.elementos).toHaveLength(1);
    expect(r.elementos[0].id_usuario).toBe(editor);
    expect(r.totales.almacenamiento_bytes).toBeGreaterThanOrEqual(
      png.length * 2,
    );
  });
  it('05 guarda bytes originales, sin transformación, y confirma consumo', async () => {
    const r = await cargar();
    expect(subir.mock.calls[0][0]).toEqual(png);
    expect(r.entrega_proveedor).toBe('authenticated');
    expect(await cuotas.resumen(editor)).toMatchObject({
      consumo_bytes: png.length,
      reservado_bytes: 0,
      almacenamiento_bytes: png.length,
    });
  });
  it('06 rechaza imagen menor a 600 por lado', async () => {
    const b = await sharp({
      create: { width: 599, height: 800, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer();
    await expect(multimedia.subir(editor, archivo(b), 'Autor')).rejects.toThrow(
      '600',
    );
    expect(subir).not.toHaveBeenCalled();
  });
  it('07 rechaza más de 2 MB', async () => {
    await expect(
      multimedia.subir(editor, archivo(Buffer.alloc(2000001)), 'Autor'),
    ).rejects.toThrow('2 MB');
  });
  it('un UUID concurrente entre editores conserva un único dueño y no retiene saldo', async () => {
    const op = randomUUID();
    const resultados = await Promise.allSettled([
      cargar(editor, op),
      cargar(otro, op),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(subir).toHaveBeenCalledTimes(1);
    expect((await cuotas.resumen(editor)).reservado_bytes).toBe(0);
    expect((await cuotas.resumen(otro)).reservado_bytes).toBe(0);
    expect(
      await prisma.operacionMultimedia.count({
        where: { id_operacion: op, estado: 'confirmada' },
      }),
    ).toBe(1);
  });
  it('conserva almacenamiento global después de cambiar el rol del propietario', async () => {
    await cargar();
    const antes = await cuotas.administrar();
    const rol = await prisma.rol.findUniqueOrThrow({
      where: { codigo: 'supervisor' },
    });
    await prisma.usuario.update({
      where: { id_usuario: editor },
      data: { id_rol: rol.id_rol },
    });
    const despues = await cuotas.administrar();
    expect(despues.totales.almacenamiento_bytes).toBe(
      antes.totales.almacenamiento_bytes,
    );
    expect(despues.totales.cantidad_imagenes).toBe(
      antes.totales.cantidad_imagenes,
    );
  });
  it('rechaza extensión falsa antes de reservar o subir', async () => {
    await expect(
      multimedia.subir(
        editor,
        { ...archivo(), originalname: 'foto.jpg' },
        'Autor',
      ),
    ).rejects.toThrow('extensión');
    expect(subir).not.toHaveBeenCalled();
    expect((await cuotas.resumen(editor)).reservado_bytes).toBe(0);
  });
  it('08 rechaza formato no permitido y MIME falso', async () => {
    const gif = await sharp(png).gif().toBuffer();
    await expect(
      multimedia.subir(editor, archivo(gif, 'image/gif'), 'Autor'),
    ).rejects.toThrow('JPEG');
    await expect(
      multimedia.subir(editor, archivo(png, 'image/jpeg'), 'Autor'),
    ).rejects.toThrow('no coincide');
  });
  it('09 rechaza archivo corrupto', async () => {
    await expect(
      multimedia.subir(editor, archivo(Buffer.from('no soy imagen')), 'Autor'),
    ).rejects.toThrow('dañado');
  });
  it('10 portada exacta 1280 × 720 y múltiplos', () => {
    expect(portadaCompatible(1280, 720)).toBe(true);
    expect(portadaCompatible(1920, 1080)).toBe(true);
  });
  it('11 portada con dimensiones suficientes pero relación incorrecta', () => {
    expect(portadaCompatible(1600, 1000)).toBe(false);
    expect(portadaCompatible(1200, 675)).toBe(false);
  });
  it('12 rechazo al superar saldo sin crear archivo remoto', async () => {
    await cuotas.resumen(editor);
    await prisma.cuotaMultimedia.update({
      where: { id_usuario: editor },
      data: { limite_bytes: BigInt(png.length - 1) },
    });
    await expect(cargar()).rejects.toThrow('saldo');
    expect(subir).not.toHaveBeenCalled();
  });
  it('13 dos cargas simultáneas nunca superan el saldo', async () => {
    await cuotas.resumen(editor);
    await prisma.cuotaMultimedia.update({
      where: { id_usuario: editor },
      data: { limite_bytes: BigInt(png.length) },
    });
    const r = await Promise.allSettled([cargar(), cargar()]);
    expect(r.filter((v) => v.status === 'fulfilled')).toHaveLength(1);
    expect(subir).toHaveBeenCalledTimes(1);
    expect((await cuotas.resumen(editor)).consumo_bytes).toBe(png.length);
  });
  it('14 carga fallida conserva reserva hasta confirmar ausencia física; recuperación persistente', async () => {
    subir.mockRejectedValueOnce(new BadGatewayException('simulado'));
    await expect(cargar()).rejects.toThrow('simulado');
    expect(await cuotas.resumen(editor)).toMatchObject({
      consumo_bytes: 0,
      reservado_bytes: png.length,
    });
    await vencerOperaciones();
    const reiniciado = new MultimediaService(
      prisma,
      {
        espacio: 'prueba',
        eliminarCargaReciente: destruir,
      } as unknown as CloudinaryService,
      cuotas,
    );
    expect((await reiniciado.reconciliar(editor)).resueltas).toBe(1);
    expect((await cuotas.resumen(editor)).reservado_bytes).toBe(0);
  });
  it('15 reintento de respuesta perdida y reintentos concurrentes no duplican consumo', async () => {
    const op = randomUUID();
    const primero = await cargar(editor, op);
    const segundo = await cargar(editor, op);
    expect(segundo.id_recurso_multimedia).toBe(primero.id_recurso_multimedia);
    expect(subir).toHaveBeenCalledTimes(1);
    expect((await cuotas.resumen(editor)).consumo_bytes).toBe(png.length);
  });
  it('16 reutilizar un recurso en dos versiones no consume cuota adicional', async () => {
    const r = await cargar();
    await asociar(r.id_recurso_multimedia);
    await asociar(r.id_recurso_multimedia);
    expect((await cuotas.resumen(editor)).consumo_bytes).toBe(png.length);
  });
  it('17 eliminación confirmada devuelve cuota una sola vez', async () => {
    const r = await cargar();
    await multimedia.eliminar(
      editor,
      r.id_recurso_multimedia,
      r.id_recurso_multimedia,
    );
    await multimedia.eliminar(
      editor,
      r.id_recurso_multimedia,
      r.id_recurso_multimedia,
    );
    expect(destruir).toHaveBeenCalledTimes(1);
    expect(await cuotas.resumen(editor)).toMatchObject({
      consumo_bytes: 0,
      almacenamiento_bytes: 0,
    });
  });
  it('18 eliminación histórica libera almacenamiento sin acreditar periodo actual', async () => {
    const r = await cargar();
    const q = await prisma.cuotaMultimedia.findUniqueOrThrow({
      where: { id_usuario: editor },
    });
    await prisma.cuotaMultimedia.update({
      where: { id_usuario: editor },
      data: {
        asignada_en: new Date(q.asignada_en.getTime() - DURACION_PERIODO),
      },
    });
    const nuevo = await cargar();
    await multimedia.eliminar(
      editor,
      r.id_recurso_multimedia,
      r.id_recurso_multimedia,
    );
    expect(await cuotas.resumen(editor)).toMatchObject({
      consumo_bytes: png.length,
      almacenamiento_bytes: nuevo.tamano_bytes,
    });
  });
  it('19 no elimina imágenes referenciadas; tampoco permite a otro Editor', async () => {
    const r = await cargar();
    await asociar(r.id_recurso_multimedia);
    await expect(
      multimedia.eliminar(
        editor,
        r.id_recurso_multimedia,
        r.id_recurso_multimedia,
      ),
    ).rejects.toThrow('referencias');
    await expect(
      multimedia.eliminar(
        otro,
        r.id_recurso_multimedia,
        r.id_recurso_multimedia,
      ),
    ).rejects.toThrow('disponible');
    expect(destruir).not.toHaveBeenCalled();
  });
  it('20 renovación en límite exacto de 30 días sin acumular saldo', async () => {
    const q = await cuotas.resumen(editor);
    const f = new Date(q.inicio.getTime() + DURACION_PERIODO);
    const n = await cuotas.resumen(editor, f);
    expect(n.inicio).toEqual(f);
    expect(n.consumo_bytes).toBe(0);
    expect(n.limite_bytes).toBe(100000000);
  });
  it('21 reinicio después de varios periodos vencidos conserva ancla', async () => {
    const q = await cuotas.resumen(editor);
    const instante = new Date(q.inicio.getTime() + DURACION_PERIODO * 4 + 5000);
    const nuevo = new CuotasService(prisma);
    const n = await nuevo.resumen(editor, instante);
    expect(n.inicio.getTime()).toBe(q.inicio.getTime() + DURACION_PERIODO * 4);
  });
  it('22 reducir cuota bajo consumo bloquea nuevas cargas sin borrar imágenes', async () => {
    const r = await cargar();
    const u = await prisma.usuario.findUniqueOrThrow({
      where: { id_usuario: editor },
    });
    await cuotas.modificar(admin, editor, 1, u.nombre_usuario);
    await expect(cargar()).rejects.toThrow('saldo');
    expect((await cuotas.resumen(editor)).disponible_bytes).toBe(0);
    expect(
      await prisma.recursoMultimedia.findUnique({
        where: { id_recurso_multimedia: r.id_recurso_multimedia },
      }),
    ).not.toBeNull();
  });
  it('23 imagen inédita privada: propietario sí, anónimo/otro Editor/Superadmin sin envío no', async () => {
    const r = await cargar();
    await expect(entrega.obtener(r.id_recurso_multimedia)).rejects.toThrow(
      'disponible',
    );
    await expect(
      entrega.obtener(r.id_recurso_multimedia, {
        id_usuario: otro,
        rol: 'editor',
      }),
    ).rejects.toThrow();
    await expect(
      entrega.obtener(r.id_recurso_multimedia, {
        id_usuario: admin,
        rol: 'superadmin',
      }),
    ).rejects.toThrow();
    expect(
      (
        await entrega.obtener(r.id_recurso_multimedia, {
          id_usuario: editor,
          rol: 'editor',
        })
      ).buffer,
    ).toEqual(png);
  });
  it('24 publicación vigente sirve imagen; al retirar una referencia compartida sigue disponible hasta retirar todas', async () => {
    const r = await cargar();
    const referencias = [
      await asociar(r.id_recurso_multimedia, 'cerrada'),
      await asociar(r.id_recurso_multimedia, 'cerrada'),
    ];
    for (const { n, v } of referencias) {
      await prisma.revisionEditorial.create({
        data: {
          id_version_noticia: v.id_version_noticia,
          id_usuario_supervisor: supervisor,
          decision: 'aprobada',
          modalidad_autorizada: 'inmediata',
          publicacion_autorizada_en: new Date(Date.now() - 1000),
          contenido_evaluado: {},
        },
      });
      await prisma.noticia.update({
        where: { id_noticia: n.id_noticia },
        data: {
          estado_publicacion: 'publicada',
          publicada_en: new Date(Date.now() - 1000),
          id_version_publica: v.id_version_noticia,
        },
      });
    }
    await prisma.versionNoticia.update({
      where: { id_version_noticia: referencias[0].v.id_version_noticia },
      data: {
        cuerpo_html: `<p>Texto</p><img src="/api/multimedia/imagenes/${r.id_recurso_multimedia}/contenido" data-recurso-id="${r.id_recurso_multimedia}" alt="Descripción">`,
      },
    });
    const vistaPublica = await new PublicoService(prisma).consultar(
      referencias[0].n.slug,
    );
    expect(vistaPublica.cuerpo_html).toContain(
      `/api/publico/imagenes/${r.id_recurso_multimedia}`,
    );
    expect(vistaPublica.cuerpo_html).not.toContain('/api/multimedia/');
    await request(app.getHttpServer())
      .get(`/api/publico/imagenes/${r.id_recurso_multimedia}`)
      .expect('Cache-Control', 'no-store')
      .expect('Content-Type', /image\/png/)
      .expect(200);
    expect((await entrega.obtener(r.id_recurso_multimedia)).buffer).toEqual(
      png,
    );
    await prisma.noticia.update({
      where: { id_noticia: referencias[0].n.id_noticia },
      data: { estado_publicacion: 'despublicada' },
    });
    await expect(
      entrega.obtener(r.id_recurso_multimedia),
    ).resolves.toBeDefined();
    await prisma.noticia.update({
      where: { id_noticia: referencias[1].n.id_noticia },
      data: { retiro_programado_en: new Date(0) },
    });
    await expect(entrega.obtener(r.id_recurso_multimedia)).rejects.toThrow();
  });
  it('25 inventario identifica portadas antiguas sin despublicar ni modificar', async () => {
    const r = await cargar();
    await prisma.recursoMultimedia.update({
      where: { id_recurso_multimedia: r.id_recurso_multimedia },
      data: { ancho_px: 1200, alto_px: 675 },
    });
    const { v } = await asociar(r.id_recurso_multimedia);
    expect(
      (await cuotas.portadasIncompatibles()).some(
        (p) => p.id_version === v.id_version_noticia,
      ),
    ).toBe(true);
  });
  it('Supervisor accede solo al contenido enviado de su equipo', async () => {
    const r = await cargar();
    const { v } = await asociar(r.id_recurso_multimedia);
    await expect(
      entrega.obtener(r.id_recurso_multimedia, {
        id_usuario: supervisor,
        rol: 'supervisor',
      }),
    ).rejects.toThrow();
    await prisma.versionNoticia.update({
      where: { id_version_noticia: v.id_version_noticia },
      data: { estado_trabajo: 'pendiente_aprobacion' },
    });
    await expect(
      entrega.obtener(r.id_recurso_multimedia, {
        id_usuario: supervisor,
        rol: 'supervisor',
      }),
    ).resolves.toBeDefined();
    await prisma.versionNoticia.update({
      where: { id_version_noticia: v.id_version_noticia },
      data: { estado_trabajo: 'devuelta' },
    });
    await expect(
      entrega.obtener(r.id_recurso_multimedia, {
        id_usuario: supervisor,
        rol: 'supervisor',
      }),
    ).resolves.toBeDefined();
    await prisma.versionNoticia.update({
      where: { id_version_noticia: v.id_version_noticia },
      data: { estado_trabajo: 'pendiente_aprobacion' },
    });
    await expect(
      entrega.obtener(r.id_recurso_multimedia, {
        id_usuario: supervisorAjeno,
        rol: 'supervisor',
      }),
    ).rejects.toThrow();
    await expect(
      entrega.obtener(r.id_recurso_multimedia, {
        id_usuario: admin,
        rol: 'superadmin',
      }),
    ).resolves.toBeDefined();
  });
  it('fallo de eliminación no acredita saldo; conciliación posterior sí', async () => {
    const r = await cargar();
    destruir.mockRejectedValueOnce(new Error('proveedor no disponible'));
    await expect(
      multimedia.eliminar(
        editor,
        r.id_recurso_multimedia,
        r.id_recurso_multimedia,
      ),
    ).rejects.toThrow('No se ha devuelto');
    expect((await cuotas.resumen(editor)).consumo_bytes).toBe(png.length);
    await vencerOperaciones();
    await multimedia.reconciliar(editor);
    expect((await cuotas.resumen(editor)).consumo_bytes).toBe(0);
  });
  it('fallo PostgreSQL posterior a carga mantiene la operación recuperable sin consumo', async () => {
    const transaccion = prisma.$transaction.bind(prisma);
    const fallo = jest
      .spyOn(prisma, '$transaction')
      .mockImplementationOnce(transaccion)
      .mockRejectedValueOnce(new Error('confirmación fallida'));
    try {
      await expect(cargar()).rejects.toThrow('confirmación fallida');
    } finally {
      fallo.mockRestore();
    }
    expect(await cuotas.resumen(editor)).toMatchObject({
      consumo_bytes: 0,
      reservado_bytes: png.length,
    });
    await vencerOperaciones();
    await multimedia.reconciliar(editor);
    expect((await cuotas.resumen(editor)).reservado_bytes).toBe(0);
  });
  it('misma operación simultánea y huella distinta no duplican archivos', async () => {
    const op = randomUUID();
    const resultados = await Promise.allSettled([
      cargar(editor, op),
      cargar(editor, op),
    ]);
    expect(
      resultados.filter((r) => r.status === 'fulfilled').length,
    ).toBeGreaterThanOrEqual(1);
    expect(subir).toHaveBeenCalledTimes(1);
    await expect(
      multimedia.subir(editor, archivo(), 'Crédito cambiado', op),
    ).rejects.toThrow('otro archivo');
    expect((await cuotas.resumen(editor)).consumo_bytes).toBe(png.length);
  });
  it('un original con metadatos remotos inconsistentes se concilia sin consumir cuota', async () => {
    const metadatos = await subir(
      png,
      `portal-noticias/editorial/${randomUUID()}`,
    );
    subir.mockClear();
    subir.mockImplementationOnce(async (_b, id) => ({
      ...metadatos,
      public_id: id,
      width: 1,
    }));
    await expect(cargar()).rejects.toThrow('inconsistentes');
    expect((await cuotas.resumen(editor)).consumo_bytes).toBe(0);
    await vencerOperaciones();
    await multimedia.reconciliar(editor);
    expect((await cuotas.resumen(editor)).reservado_bytes).toBe(0);
  });
  it('un conciliador antiguo no elimina ni acredita un reintento nuevo tras perder su reclamo', async () => {
    const id = randomUUID();
    subir.mockRejectedValueOnce(new BadGatewayException('respuesta perdida'));
    await expect(cargar(editor, id)).rejects.toThrow();
    await vencerOperaciones();
    let iniciar!: () => void, terminar!: () => void;
    const iniciado = new Promise<void>((r) => {
      iniciar = r;
    });
    const detenido = new Promise<void>((r) => {
      terminar = r;
    });
    destruir.mockImplementationOnce(async () => {
      iniciar();
      await detenido;
    });
    const anterior = multimedia.reconciliar(editor);
    await iniciado;
    await vencerOperaciones();
    await multimedia.reconciliar(editor);
    const imagen = await cargar(editor, id);
    terminar();
    await anterior;
    expect(destruir.mock.calls[0][0]).not.toBe(imagen.identificador_externo);
    expect(await cuotas.resumen(editor)).toMatchObject({
      consumo_bytes: png.length,
      reservado_bytes: 0,
      cantidad_imagenes: 1,
    });
  });
  it('también protege referencias existentes solo en el cuerpo guardado', async () => {
    const r = await cargar();
    const { v } = await asociar(r.id_recurso_multimedia);
    await prisma.usoRecursoVersion.deleteMany({
      where: { id_version_noticia: v.id_version_noticia },
    });
    await prisma.versionNoticia.update({
      where: { id_version_noticia: v.id_version_noticia },
      data: {
        cuerpo_html: `<img src="/api/multimedia/imagenes/${r.id_recurso_multimedia}/contenido">`,
      },
    });
    await expect(
      multimedia.eliminar(
        editor,
        r.id_recurso_multimedia,
        r.id_recurso_multimedia,
      ),
    ).rejects.toThrow('referencias');
    expect(destruir).not.toHaveBeenCalled();
  });
  it('respuesta API no expone URL CDN ni identificadores internos y exige operación UUID', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/multimedia/imagenes')
      .set('x-bloque01', editor)
      .field('credito_origen', 'Autor')
      .field('id_operacion', randomUUID())
      .attach('archivo', png, { filename: 'a.png', contentType: 'image/png' })
      .expect(201);
    expect(res.body.ubicacion).toMatch(/^\/api\/multimedia\/imagenes\//);
    expect(res.body).not.toHaveProperty('identificador_externo');
    expect(JSON.stringify(res.body)).not.toContain('res.cloudinary.com');
    await request(app.getHttpServer())
      .post('/api/multimedia/imagenes')
      .set('x-bloque01', editor)
      .field('credito_origen', 'Autor')
      .attach('archivo', png, { filename: 'a.png', contentType: 'image/png' })
      .expect(400);
  });
});
