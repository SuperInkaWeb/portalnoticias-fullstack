import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import { randomUUID, createHash } from 'node:crypto';
import { PrismaService } from '../src/base-datos/prisma.service';
import { AccesoService } from '../src/acceso/acceso.service';
import { ConfiguracionModule } from '../src/configuracion/configuracion.module';
import { CloudinaryService } from '../src/multimedia/cloudinary.service';
import { ConfiguracionService } from '../src/configuracion/configuracion.service';
import sharp from 'sharp';
import { configurarApi } from '../src/configurar-api';
const { crearPrimerSuperadmin } = require('../scripts/primer-superadmin.cjs');
const { cargarContenido } = require('../scripts/cargar-contenido-inicial.cjs');
const ejecutar = process.env.PRUEBAS_BLOQUE04 === '1' ? describe : describe.skip;

ejecutar('B04/B06 · configuración, alta inicial y carga local aislada', () => {
  let app: INestApplication, prisma: PrismaService;
  const actores = { editor: randomUUID(), supervisor: randomUUID(), superadmin: randomUUID() };
  const ruta = '/api/administracion/configuracion';
  const api = () => request(app.getHttpServer());
  const subir = jest.fn(async (buffer: Buffer, id: string) => ({ public_id: id, type: 'authenticated', resource_type: 'image', bytes: buffer.length }));
  const descargar = jest.fn(async () => Buffer.from('imagen'));
  const limpiar = jest.fn(async () => {});
  const datos = {
    nombre_portal: 'Portal de prueba', lema: 'Lema de prueba', logo_url: '/marca.png', favicon_url: '/favicon.ico',
    descripcion_institucional: 'Descripción de prueba', correo_contacto: 'contacto@prueba.invalid', telefono_contacto: '+51 123456789',
    politica_privacidad: '<script>texto sin ejecutar</script>', terminos_condiciones: 'Términos de prueba',
    zona_horaria: 'America/Lima', idioma: 'es-PE', pais: 'PE', sugerir_publicidad: false, enlaces_sociales: [{ titulo: 'Red de prueba', url: 'https://red.invalid/perfil', icono: 'generico' }],
  };
  const identidad = { nombre: 'Administrador de prueba', correo: 'admin@prueba.invalid', emisor: 'https://identidad.invalid/', sujeto: 'prueba|b04', conexion: 'prueba' };
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL || '');
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/portal_bloque04_qa') throw new Error('Solo se permite la base PostgreSQL aislada portal_bloque04_qa.');
    const modulo = await Test.createTestingModule({ imports: [ConfiguracionModule] }).overrideProvider(AccesoService).useValue({
      consultarCuenta: (_iss: string, _sub: string, rol: keyof typeof actores) => ({ id_usuario: actores[rol], rol, nombre: 'Prueba' }),
    }).overrideProvider(CloudinaryService).useValue({ subirImagen: subir, descargarImagen: descargar, eliminarInstitucional: limpiar }).compile();
    prisma = modulo.get(PrismaService);
    for (const codigo of ['editor', 'supervisor']) {
      const rol = await prisma.rol.findUniqueOrThrow({ where: { codigo } });
      await prisma.usuario.create({ data: { id_usuario: actores[codigo], id_rol: rol.id_rol, nombre_usuario: 'Prueba B04/B06', activo: true } });
    }
    app = modulo.createNestApplication(); app.useLogger(false);
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const rol = req.header('x-rol');
      if (rol) Object.assign(req, { oidc: { isAuthenticated: () => true, idToken: rol, idTokenClaims: { iss: identidad.emisor, sub: rol } } });
      next();
    });
    configurarApi(app); await app.init();
  });
  afterAll(async () => {
    if (!prisma) return;
    try {
      await prisma.limpiezaInstitucional.deleteMany(); await prisma.enlaceSocial.deleteMany(); await prisma.configuracionPortal.deleteMany();
      await prisma.eventoHistorial.deleteMany(); await prisma.versionAutor.deleteMany();
      await prisma.versionNoticia.deleteMany(); await prisma.noticia.deleteMany(); await prisma.firmaEditorial.deleteMany();
      await prisma.identidadAcceso.deleteMany(); await prisma.usuario.deleteMany();
    } finally { await app?.close(); }
  });
  it('crea el primer Superadmin una vez y rechaza otra identidad o promoción', async () => {
    expect(await crearPrimerSuperadmin(prisma, identidad)).toEqual({ creado: true });
    expect(await crearPrimerSuperadmin(prisma, identidad)).toEqual({ creado: false });
    await expect(crearPrimerSuperadmin(prisma, { ...identidad, sujeto: 'otra-identidad' })).rejects.toThrow();
    const administradores = await prisma.usuario.findMany({ where: { rol: { codigo: 'superadmin' } } });
    expect(administradores).toHaveLength(1); actores.superadmin = administradores[0].id_usuario;
  });
  it('restringe lectura/escritura administrativa al Superadmin', async () => {
    await api().get(ruta).expect(401); await api().put(ruta).send(datos).expect(401);
    for (const rol of ['editor', 'supervisor']) {
      await api().get(ruta).set('x-rol', rol).expect(403);
      await api().put(ruta).set('x-rol', rol).send(datos).expect(403);
    }
    await api().get(ruta).set('x-rol', 'superadmin').expect(200);
  });
  it('persiste toda la configuración y redes sin duplicarlas ni filtrar infraestructura', async () => {
    await api().put(ruta).set('x-rol', 'superadmin').send(datos).expect(200, datos);
    await api().put(ruta).set('x-rol', 'superadmin').send(datos).expect(200, datos);
    expect(await prisma.enlaceSocial.count()).toBe(1);
    const publica = await api().get('/api/publico/configuracion').expect(200);
    expect(publica.body).toEqual(datos);
    expect(Object.keys(publica.body).sort()).toEqual(Object.keys(datos).sort());
    expect(publica.text).not.toMatch(/DATABASE_URL|AUTH0|id_usuario|token|password/i);
  });
  it('rechaza zona ajena a Lima, campos secretos y URLs ejecutables o con credenciales', async () => {
    for (const extra of [
      { zona_horaria: 'UTC' }, { DATABASE_URL: 'no debe aceptarse' }, { logo_url: 'javascript:alert(1)' },
      { favicon_url: '//otro.invalid/icon.ico' }, { logo_url: 'https://usuario:clave@otro.invalid/logo.png' },
      { enlaces_sociales: [{ titulo: 'Red', url: 'data:text/html,peligro' }] }, { nombre_portal: ' ' },
    ]) await api().put(ruta).set('x-rol', 'superadmin').send({ ...datos, ...extra }).expect(400);
    expect((await api().get('/api/publico/configuracion')).body).toEqual(datos);
  });
  it('persiste aviso opcional y conserva su valor ante clientes anteriores', async () => {
    await api().put(ruta).set('x-rol', 'superadmin').send({ ...datos, sugerir_publicidad: true }).expect(200);
    const { sugerir_publicidad: _, ...anterior } = datos;
    await api().put(ruta).set('x-rol', 'superadmin').send(anterior).expect(200);
    expect((await api().get('/api/publico/configuracion')).body.sugerir_publicidad).toBe(true);
  });
  it('carga logo y favicon válidos, limita entrega a vigentes y conserva la marca ante errores', async () => {
    const png = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#123456' } }).png().toBuffer();
    const logo = await png(128, 64), favicon = await png(32, 32);
    const enviar = (rol: string, buffer: Buffer) => api().put(ruta + '/imagenes').set('x-rol', rol)
      .field('configuracion', JSON.stringify({ ...datos, enlaces_sociales: [{ ...datos.enlaces_sociales[0], icono: 'instagram' }] }))
      .attach('logo', logo, { filename: 'logo.png', contentType: 'image/png' })
      .attach('favicon', buffer, { filename: 'favicon.png', contentType: 'image/png' });
    await enviar('editor', favicon).expect(403);
    await enviar('superadmin', logo).expect(400);
    expect(subir).not.toHaveBeenCalled();
    const resultado = (await enviar('superadmin', favicon).expect(200)).body;
    expect(resultado.logo_url).toMatch(/^\/api\/publico\/configuracion\/imagenes\//);
    expect(resultado.enlaces_sociales[0].icono).toBe('instagram');
    await api().get(resultado.logo_url).expect(200);
    subir.mockRejectedValueOnce(new Error('fallo simulado'));
    await enviar('superadmin', favicon).expect(500);
    expect((await api().get('/api/publico/configuracion')).body.logo_url).toBe(resultado.logo_url);
    await api().put(ruta).set('x-rol', 'superadmin').send(datos).expect(200);
    await api().get(resultado.logo_url).expect(404);
    expect(await prisma.limpiezaInstitucional.count()).toBe(3);
    await prisma.limpiezaInstitucional.updateMany({ data: { intentar_desde: new Date(0) } });
    await app.get(ConfiguracionService).limpiarPendientes();
    expect(limpiar).toHaveBeenCalledTimes(3);
    expect(await prisma.limpiezaInstitucional.count()).toBe(0);
  });
  function manifiesto(cantidad = 1) {
    return { version: 1, articulos: Array.from({ length: cantidad }, (_, i) => ({
      tipo: 'articulo', sha256: createHash('sha256').update('fixture-importacion-' + i).digest('hex'), ruta: 'fixture-' + i + '.docx',
      titulo: 'Noticia de prueba ' + i, antetitulo: 'Prueba', parrafos: ['Texto original <seguro>.'], autores: ['Firma de prueba'], fuentes: ['https://fuente.invalid/'],
      seccion: 'Arte, diseño y moda', categoria: 'Literatura',
    })) };
  }
  it('registra pendientes sin inventar usuarios ni cargar propuestas sin Editor', async () => {
    const usuarios = await prisma.usuario.count();
    const resultado = await cargarContenido(prisma, manifiesto(), undefined, true);
    expect(resultado.insertadas).toBe(0); expect(resultado.pendientes).toHaveLength(1);
    expect(await prisma.usuario.count()).toBe(usuarios);
    expect(await prisma.noticia.count()).toBe(0);
  });
  it('carga borradores con clasificación, firma y fuentes; reejecutar conserva ediciones', async () => {
    const fuente = manifiesto();
    const sinIdentidad = await cargarContenido(prisma, fuente, actores.editor, true);
    expect(sinIdentidad.insertadas).toBe(0);
    expect(sinIdentidad.pendientes[0].motivo).toContain('identidad de acceso activa');
    await prisma.identidadAcceso.create({ data: {
      id_usuario: actores.editor, emisor: identidad.emisor, sujeto: 'prueba|editor', conexion: 'prueba',
    } });
    expect((await cargarContenido(prisma, fuente, actores.editor, false)).insertadas).toBe(0);
    expect((await cargarContenido(prisma, fuente, actores.editor, true)).insertadas).toBe(1);
    const noticia = await prisma.noticia.findFirstOrThrow({ include: { versiones: { include: { autores: true } } } });
    expect(noticia.estado_publicacion).toBe('sin_publicar'); expect(noticia.id_version_publica).toBeNull();
    expect(noticia.versiones[0].estado_trabajo).toBe('borrador');
    expect(noticia.versiones[0].autores[0].nombre_publico_autor).toBe('Firma de prueba');
    expect(noticia.versiones[0].fuentes).toBe('https://fuente.invalid/');
    expect(noticia.versiones[0].cuerpo_html).toContain('&lt;seguro&gt;');
    await prisma.versionNoticia.update({ where: { id_version_noticia: noticia.versiones[0].id_version_noticia }, data: { titulo: 'Edición conservada' } });
    expect((await cargarContenido(prisma, fuente, actores.editor, true)).existentes).toBe(1);
    expect((await prisma.versionNoticia.findUniqueOrThrow({ where: { id_version_noticia: noticia.versiones[0].id_version_noticia } })).titulo).toBe('Edición conservada');
    expect(await prisma.noticia.count()).toBe(1);
  });
  it('respeta el límite de cinco borradores sin inventar otros Editores', async () => {
    const resultado = await cargarContenido(prisma, manifiesto(7), actores.editor, true);
    expect(resultado.existentes).toBe(1); expect(resultado.insertadas).toBe(4); expect(resultado.pendientes).toHaveLength(2);
    expect(await prisma.noticia.count()).toBe(5);
    expect(await prisma.firmaEditorial.count()).toBe(1);
  });
});
