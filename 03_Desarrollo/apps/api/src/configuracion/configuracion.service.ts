import { BadGatewayException, BadRequestException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { CloudinaryService } from '../multimedia/cloudinary.service';
import { validarArchivoBanner } from '../publicidad/archivo-banner.service';
import { PrismaService } from '../base-datos/prisma.service';
import { ConfiguracionDto, ICONOS_SOCIALES } from './configuracion.dto';

export const CONFIGURACION_INICIAL = {
  nombre_portal: 'Portal de Noticias', lema: 'Historias para nuestra comunidad',
  logo_url: null, favicon_url: null, descripcion_institucional: null,
  correo_contacto: null, telefono_contacto: null, politica_privacidad: null,
  terminos_condiciones: null, zona_horaria: 'America/Lima', idioma: 'es-PE', pais: 'PE',
  sugerir_publicidad: false,
  enlaces_sociales: [] as { titulo: string; url: string; icono: string }[],
};
const prefijo = '/api/publico/configuracion/imagenes/';
const carpeta = 'portal-noticias/institucional/';
const recurso = /^\/api\/publico\/configuracion\/imagenes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(jpeg|png|webp)$/i;
export function urlPublicaSegura(valor: string, relativa = false) {
  if (/[\s\\\u0000-\u001f]/.test(valor)) return false;
  if (relativa && /^\/(?!\/)/.test(valor)) return true;
  try {
    const url = new URL(valor);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

@Injectable()
export class ConfiguracionService implements OnApplicationBootstrap, OnModuleDestroy {
  private reloj?: ReturnType<typeof setInterval>;
  private ocupado = false;
  private logger = new Logger(ConfiguracionService.name);
  constructor(private readonly prisma: PrismaService, private readonly cloudinary: CloudinaryService) {}
  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    this.reloj = setInterval(() => void this.limpiarPendientes(), 60_000);
    this.reloj.unref();
  }
  onModuleDestroy() { if (this.reloj) clearInterval(this.reloj); }

  async consultar() {
    const datos = await this.prisma.configuracionPortal.findUnique({
      where: { id_configuracion_portal: 1 },
      select: {
        nombre_portal: true, lema: true, logo_url: true, favicon_url: true,
        descripcion_institucional: true, correo_contacto: true, telefono_contacto: true,
        politica_privacidad: true, terminos_condiciones: true, zona_horaria: true,
        idioma: true, pais: true, sugerir_publicidad: true,
        enlaces_sociales: { where: { activo: true }, orderBy: { orden: 'asc' }, select: { titulo: true, url: true, icono: true } },
      },
    });
    return datos ? { ...datos, enlaces_sociales: datos.enlaces_sociales.map(e => ({ ...e, icono: ICONOS_SOCIALES.some(i => i === e.icono) ? e.icono : 'generico' })) } : CONFIGURACION_INICIAL;
  }

  async guardar(actor: string, datos: ConfiguracionDto, archivos?: { logo?: Express.Multer.File[]; favicon?: Express.Multer.File[] }) {
    if (!datos.nombre_portal.trim()) throw new BadRequestException('Indica el nombre del portal.');
    for (const valor of [datos.logo_url, datos.favicon_url])
      if (valor && !urlPublicaSegura(valor, true)) throw new BadRequestException('La imagen requiere una URL HTTPS o una ruta local absoluta.');
    for (const enlace of datos.enlaces_sociales)
      if (!enlace.titulo.trim() || !urlPublicaSegura(enlace.url)) throw new BadRequestException('Revisa el nombre y la URL HTTPS de las redes sociales.');
    const preparados = await Promise.all((['logo', 'favicon'] as const).flatMap(tipo => {
      const archivo = archivos?.[tipo]?.[0];
      return archivo ? [this.preparar(tipo, archivo)] : [];
    }));
    const actual = await this.consultar();
    for (const url of [datos.logo_url, datos.favicon_url]) {
      if (url?.startsWith(prefijo) && ![actual.logo_url, actual.favicon_url].includes(url))
        throw new BadRequestException('La referencia institucional no está vigente.');
    }
    const nuevos = new Set<string>();
    for (const p of preparados) {
      const id = randomUUID();
      const externo = carpeta + id;
      await this.prisma.limpiezaInstitucional.create({ data: { identificador_externo: externo, intentar_desde: new Date(Date.now() + 600_000) } });
      const respuesta = await this.cloudinary.subirImagen(p.archivo.buffer, externo);
      if (respuesta.type !== 'authenticated' || respuesta.resource_type !== 'image' || respuesta.bytes !== p.archivo.buffer.length)
        throw new BadGatewayException('No se confirmó la imagen institucional.');
      const url = prefijo + id + '.' + p.formato;
      nuevos.add(url);
      datos[p.tipo === 'logo' ? 'logo_url' : 'favicon_url'] = url;
    }
    const campos = {
      nombre_portal: datos.nombre_portal.trim(), lema: datos.lema?.trim() || null,
      logo_url: datos.logo_url || null, favicon_url: datos.favicon_url || null,
      descripcion_institucional: datos.descripcion_institucional?.trim() || null,
      correo_contacto: datos.correo_contacto || null, telefono_contacto: datos.telefono_contacto || null,
      politica_privacidad: datos.politica_privacidad || null, terminos_condiciones: datos.terminos_condiciones || null,
      zona_horaria: 'America/Lima', idioma: datos.idioma, pais: datos.pais,
      id_usuario_actualizador: actor,
      ...(typeof datos.sugerir_publicidad === 'boolean' ? { sugerir_publicidad: datos.sugerir_publicidad } : {}),
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(40404)`;
      const previa = await tx.configuracionPortal.findUnique({ where: { id_configuracion_portal: 1 } });
      const anteriores = [previa?.logo_url, previa?.favicon_url];
      const vigentes = [campos.logo_url, campos.favicon_url];
      for (const url of vigentes) {
        if (!url?.startsWith(prefijo)) continue;
        const coincidencia = recurso.exec(url);
        if (!coincidencia || (!anteriores.includes(url) && !nuevos.has(url)))
          throw new BadRequestException('La referencia institucional no está vigente.');
        if (nuevos.has(url) && !(await tx.limpiezaInstitucional.findUnique({ where: { identificador_externo: carpeta + coincidencia[1] } })))
          throw new BadRequestException('La carga institucional caducó.');
      }
      await tx.configuracionPortal.upsert({ where: { id_configuracion_portal: 1 }, create: { id_configuracion_portal: 1, ...campos }, update: campos });
      for (const url of nuevos) {
        await tx.limpiezaInstitucional.delete({ where: { identificador_externo: carpeta + recurso.exec(url)![1] } });
      }
      for (const url of anteriores) {
        const id = url && recurso.exec(url)?.[1];
        if (!id || vigentes.includes(url ?? null)) continue;
        await tx.limpiezaInstitucional.upsert({ where: { identificador_externo: carpeta + id }, create: { identificador_externo: carpeta + id, intentar_desde: new Date() }, update: {} });
      }
      await tx.enlaceSocial.deleteMany({ where: { id_configuracion_portal: 1 } });
      if (datos.enlaces_sociales.length) await tx.enlaceSocial.createMany({ data: datos.enlaces_sociales.map((e, orden) => ({ id_configuracion_portal: 1, id_usuario_actualizador: actor, titulo: e.titulo.trim(), url: e.url, icono: e.icono ?? 'generico', orden })) });
      await tx.eventoHistorial.create({ data: { id_usuario_actor: actor, origen: 'usuario', accion: 'configuracion_actualizada', elemento_tipo: 'configuracion_portal', id_elemento: '1' } });
    });
    return this.consultar();
  }

  private async preparar(tipo: 'logo' | 'favicon', archivo: Express.Multer.File) {
    if (archivo.buffer.length > (tipo === 'logo' ? 1_000_000 : 100_000))
      throw new BadRequestException('El archivo supera el peso permitido.');
    const { formato } = await validarArchivoBanner(archivo);
    const { width = 0, height = 0 } = await sharp(archivo.buffer).metadata();
    if (tipo === 'logo' ? width < 64 || width > 1600 || height < 32 || height > 800
      : formato !== 'png' || width !== height || ![32, 48, 64].includes(width))
      throw new BadRequestException('Dimensiones o formato institucional incompatibles.');
    return { tipo, archivo, formato };
  }

  async imagen(nombre: string) {
    const coincidencia = recurso.exec(prefijo + nombre);
    if (!coincidencia) throw new NotFoundException();
    const datos = await this.consultar();
    if (![datos.logo_url, datos.favicon_url].includes(prefijo + nombre)) throw new NotFoundException();
    return { buffer: await this.cloudinary.descargarImagen(carpeta + coincidencia[1], coincidencia[2], 'authenticated'), tipo: 'image/' + coincidencia[2] };
  }

  async limpiarPendientes() {
    if (this.ocupado) return;
    this.ocupado = true;
    try {
      for (let i = 0; i < 5; i++) {
        const procesada = await this.prisma.$transaction(async tx => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(40404)`;
          const fila = await tx.limpiezaInstitucional.findFirst({ where: { intentar_desde: { lte: new Date() } } });
          if (!fila) return false;
          const datos = await tx.configuracionPortal.findUnique({ where: { id_configuracion_portal: 1 } });
          const ids = [datos?.logo_url, datos?.favicon_url].map(url => url ? recurso.exec(url)?.[1] : undefined);
          if (!ids.some(id => id && carpeta + id === fila.identificador_externo)) {
            try { await this.cloudinary.eliminarInstitucional(fila.identificador_externo); }
            catch {
              await tx.limpiezaInstitucional.update({ where: { identificador_externo: fila.identificador_externo }, data: { intentar_desde: new Date(Date.now() + 600_000) } });
              return true;
            }
          }
          await tx.limpiezaInstitucional.delete({ where: { identificador_externo: fila.identificador_externo } });
          return true;
        }, { timeout: 20_000 });
        if (!procesada) break;
      }
    } catch { this.logger.warn('La limpieza institucional se reintentará.'); }
    finally { this.ocupado = false; }
  }
}
