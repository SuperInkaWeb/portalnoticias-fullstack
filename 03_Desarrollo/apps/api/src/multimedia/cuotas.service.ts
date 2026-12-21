import { ZONA_HORARIA_NEGOCIO } from '../zona-horaria';
import { portadaCompatible } from './limites-multimedia';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../base-datos/prisma.service';
import { Prisma } from '../generado/prisma/client';

export const CUOTA_PREDETERMINADA = 100_000_000n;
export const DURACION_PERIODO = 30 * 24 * 60 * 60 * 1000;
export function limitesPeriodo(asignada: Date, ahora: Date) {
  const numero = Math.max(
    0,
    Math.floor((ahora.getTime() - asignada.getTime()) / DURACION_PERIODO),
  );
  const inicio = new Date(asignada.getTime() + numero * DURACION_PERIODO);
  return { inicio, fin: new Date(inicio.getTime() + DURACION_PERIODO) };
}
@Injectable()
export class CuotasService {
  constructor(private readonly prisma: PrismaService) {}
  async bloquear(tx: Prisma.TransactionClient, id: string, ahora = new Date()) {
    const usuario = await tx.usuario.findFirst({
      where: { id_usuario: id },
      include: { rol: true },
    });
    if (
      !usuario ||
      (usuario.rol.codigo !== 'editor' &&
        !(await tx.cuotaMultimedia.findUnique({ where: { id_usuario: id } })))
    )
      throw new NotFoundException('El Editor no existe.');
    await tx.cuotaMultimedia.upsert({
      where: { id_usuario: id },
      create: { id_usuario: id },
      update: {},
    });
    await tx.$queryRaw`SELECT id_usuario FROM cuota_multimedia WHERE id_usuario = ${id}::uuid FOR UPDATE`;
    const cuota = await tx.cuotaMultimedia.findUniqueOrThrow({
      where: { id_usuario: id },
    });
    const fechas = limitesPeriodo(cuota.asignada_en, ahora);
    const periodo = await tx.periodoMultimedia.upsert({
      where: { id_usuario_inicio: { id_usuario: id, inicio: fechas.inicio } },
      create: { id_usuario: id, ...fechas },
      update: {},
    });
    return { cuota, periodo };
  }
  async resumenTx(
    tx: Prisma.TransactionClient,
    id: string,
    ahora = new Date(),
  ) {
    const { cuota, periodo } = await this.bloquear(tx, id, ahora);
    const almacen = await tx.recursoMultimedia.aggregate({
      where: {
        id_usuario_registrador: id,
        tipo: 'imagen',
        proveedor: 'cloudinary',
      },
      _sum: { tamano_bytes: true },
      _count: true,
    });
    const disponible =
      cuota.limite_bytes - periodo.consumo_bytes - periodo.reservado_bytes;
    return {
      id_usuario: id,
      limite_bytes: Number(cuota.limite_bytes),
      consumo_bytes: Number(periodo.consumo_bytes),
      reservado_bytes: Number(periodo.reservado_bytes),
      disponible_bytes: Number(disponible > 0n ? disponible : 0n),
      almacenamiento_bytes: almacen._sum.tamano_bytes ?? 0,
      cantidad_imagenes: almacen._count,
      inicio: periodo.inicio,
      fin: periodo.fin,
      zona_horaria: ZONA_HORARIA_NEGOCIO,
      proximo_limite:
        periodo.consumo_bytes + periodo.reservado_bytes >=
        (cuota.limite_bytes * 8n) / 10n,
    };
  }
  resumen(id: string, ahora = new Date()) {
    return this.prisma.$transaction((tx) => this.resumenTx(tx, id, ahora));
  }
  async modificar(
    actor: string,
    id: string,
    bytes: number,
    confirmacion: string,
  ) {
    if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > 1_000_000_000_000)
      throw new BadRequestException(
        'Indica una cuota entera entre 0 y 1 TB en bytes.',
      );
    return this.prisma.$transaction(async (tx) => {
      if (
        !(await tx.usuario.findFirst({
          where: {
            id_usuario: actor,
            activo: true,
            rol: { codigo: 'superadmin' },
          },
        }))
      )
        throw new ForbiddenException('Solo el Superadmin configura cuotas.');
      const usuario = await tx.usuario.findFirst({
        where: { id_usuario: id, rol: { codigo: 'editor' } },
      });
      if (usuario?.nombre_usuario !== confirmacion)
        throw new BadRequestException('Confirma el nombre exacto del Editor.');
      const { cuota } = await this.bloquear(tx, id);
      await tx.cuotaMultimedia.update({
        where: { id_usuario: id },
        data: { limite_bytes: BigInt(bytes) },
      });
      await tx.eventoHistorial.create({
        data: {
          id_usuario_actor: actor,
          origen: 'usuario',
          accion: 'cuota_multimedia_modificada',
          elemento_tipo: 'usuario',
          id_elemento: id,
          detalle: {
            anterior_bytes: cuota.limite_bytes.toString(),
            nuevo_bytes: String(bytes),
          },
        },
      });
      return this.resumenTx(tx, id);
    });
  }
  async portadasIncompatibles() {
    const usos = await this.prisma.usoRecursoVersion.findMany({
      where: { funcion: 'portada', recurso: { tipo: 'imagen' } },
      select: {
        id_recurso_multimedia: true,
        recurso: { select: { ancho_px: true, alto_px: true } },
        version: {
          select: {
            id_version_noticia: true,
            numero: true,
            titulo: true,
            estado_trabajo: true,
            noticia: {
              select: {
                id_noticia: true,
                slug: true,
                estado_publicacion: true,
                id_version_publica: true,
              },
            },
          },
        },
      },
    });
    return usos
      .filter((u) => !portadaCompatible(u.recurso.ancho_px, u.recurso.alto_px))
      .map((u) => ({
        id_recurso: u.id_recurso_multimedia,
        ancho_px: u.recurso.ancho_px,
        alto_px: u.recurso.alto_px,
        id_noticia: u.version.noticia.id_noticia,
        slug: u.version.noticia.slug,
        titulo: u.version.titulo,
        id_version: u.version.id_version_noticia,
        numero_version: u.version.numero,
        estado_trabajo: u.version.estado_trabajo,
        estado_publicacion: u.version.noticia.estado_publicacion,
        es_version_publica:
          u.version.id_version_noticia === u.version.noticia.id_version_publica,
      }));
  }
  async administrar(buscar = '', filtro = 'todos', pagina = 1) {
    const where: Prisma.UsuarioWhereInput = { rol: { codigo: 'editor' } };
    // Totales internos de todos los editores, no limitados a la página visible.
    const usuarios = await this.prisma.usuario.findMany({
      where,
      orderBy: [{ nombre_usuario: 'asc' }, { id_usuario: 'asc' }],
      select: {
        id_usuario: true,
        nombre_usuario: true,
        correo: true,
        activo: true,
      },
    });
    const filas = [] as (Awaited<ReturnType<CuotasService['resumen']>> & {
      nombre_usuario: string;
      activo: boolean;
      correo: string | null;
    })[];
    for (const u of usuarios)
      filas.push({ ...u, ...(await this.resumen(u.id_usuario)) });
    const filtradas = filas.filter(
      (f) =>
        (!buscar ||
          [f.nombre_usuario, f.correo ?? ''].some((t) =>
            t
              .toLocaleLowerCase('es-PE')
              .includes(buscar.toLocaleLowerCase('es-PE')),
          )) &&
        (filtro === 'todos' ||
          (filtro === 'agotados'
            ? f.disponible_bytes === 0
            : f.proximo_limite)),
    );
    const almacen = await this.prisma.recursoMultimedia.aggregate({
      where: { tipo: 'imagen', proveedor: 'cloudinary' },
      _sum: { tamano_bytes: true },
      _count: true,
    });
    const total = filtradas.length;
    return {
      pagina,
      total,
      total_paginas: Math.ceil(total / 20),
      elementos: filtradas.slice((pagina - 1) * 20, pagina * 20),
      totales: {
        ...filas.reduce(
          (r, f) => ({
            consumo_bytes: r.consumo_bytes + f.consumo_bytes,
            reservado_bytes: r.reservado_bytes + f.reservado_bytes,
          }),
          {
            consumo_bytes: 0,
            reservado_bytes: 0,
          },
        ),
        almacenamiento_bytes: almacen._sum.tamano_bytes ?? 0,
        cantidad_imagenes: almacen._count,
      },
    };
  }
}
