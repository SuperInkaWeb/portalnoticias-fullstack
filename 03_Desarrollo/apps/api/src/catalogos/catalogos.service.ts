import {
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../base-datos/prisma.service';
import { Prisma } from '../generado/prisma/client';
import { normalizarNombreEtiqueta } from './dto/guardar-etiqueta.dto';
import type {
  CrearEtiquetaDto,
  ModificarEtiquetaDto,
} from './dto/guardar-etiqueta.dto';
import type { SeccionRespuestaDto } from './dto/seccion-respuesta.dto';
import type {
  CrearSeccionDto,
  ModificarSeccionDto,
} from './dto/guardar-seccion.dto';
import type {
  CrearCategoriaDto,
  ModificarCategoriaDto,
} from './dto/guardar-categoria.dto';

@Injectable()
export class CatalogosService {
  constructor(private readonly prisma: PrismaService) {}

  eliminar(
    id_actor: string,
    tipo: 'seccion' | 'categoria' | 'etiqueta',
    id: string,
    confirmacion: string,
  ) {
    return this.escribir(async (tx) => {
      await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario = ${id_actor}::uuid FOR UPDATE`;
      if (
        !(await tx.usuario.findFirst({
          where: {
            id_usuario: id_actor,
            activo: true,
            rol: { codigo: 'superadmin' },
          },
        }))
      )
        throw new ForbiddenException('Tu cuenta no puede gestionar catálogos.');
      let nombre: string, activo: boolean, referencias: number;
      if (tipo === 'seccion') {
        await tx.$queryRaw`SELECT id_seccion FROM seccion WHERE id_seccion = ${id}::uuid FOR UPDATE`;
        const r = await tx.seccion.findUnique({
          where: { id_seccion: id },
          include: {
            _count: { select: { versiones: true, categorias: true } },
          },
        });
        if (!r) throw new NotFoundException('La sección no existe.');
        nombre = r.nombre_seccion;
        activo = r.activo;
        referencias = r._count.versiones;
        if (r._count.categorias)
          throw new ConflictException(
            'Primero elimina las categorías de esta sección. No se eliminarán automáticamente.',
          );
      } else if (tipo === 'categoria') {
        await tx.$queryRaw`SELECT id_categoria FROM categoria WHERE id_categoria = ${id}::uuid FOR UPDATE`;
        const r = await tx.categoria.findUnique({
          where: { id_categoria: id },
          include: { _count: { select: { versiones: true } } },
        });
        if (!r) throw new NotFoundException('La categoría no existe.');
        nombre = r.nombre_categoria;
        activo = r.activo;
        referencias = r._count.versiones;
      } else {
        await tx.$queryRaw`SELECT id_etiqueta FROM etiqueta WHERE id_etiqueta = ${id}::uuid FOR UPDATE`;
        const r = await tx.etiqueta.findUnique({
          where: { id_etiqueta: id },
          include: { _count: { select: { versiones: true } } },
        });
        if (!r) throw new NotFoundException('La etiqueta no existe.');
        nombre = r.nombre_etiqueta;
        activo = r.activo;
        referencias = r._count.versiones;
      }
      if (activo)
        throw new ConflictException(
          'Primero desactiva el registro antes de eliminarlo.',
        );
      if (confirmacion !== nombre)
        throw new BadRequestException(
          'Escribe el nombre exacto para confirmar la eliminación.',
        );
      if (referencias)
        throw new ConflictException(
          'Este registro está asociado a noticias y debe conservarse desactivado para proteger su historial.',
        );
      if (tipo === 'seccion')
        await tx.seccion.delete({ where: { id_seccion: id } });
      else if (tipo === 'categoria')
        await tx.categoria.delete({ where: { id_categoria: id } });
      else await tx.etiqueta.delete({ where: { id_etiqueta: id } });
      await tx.eventoHistorial.create({
        data: {
          id_usuario_actor: id_actor,
          origen: 'usuario',
          accion: 'catalogo_eliminado',
          elemento_tipo: tipo,
          id_elemento: id,
          detalle: { nombre },
        },
      });
      return { id, tipo, eliminado: true };
    });
  }

  listarSecciones(limite?: number): Promise<SeccionRespuestaDto[]> {
    return this.prisma.seccion.findMany({
      where: { activo: true },
      take: limite,
      orderBy: [{ orden: 'asc' }, { nombre_seccion: 'asc' }],
      select: { id_seccion: true, nombre_seccion: true, orden: true },
    });
  }

  listarSeccionesAdministracion(limite?: number) {
    return this.prisma.seccion.findMany({
      take: limite,
      orderBy: [{ orden: 'asc' }, { nombre_seccion: 'asc' }],
    });
  }

  async consultarSeccion(id_seccion: string) {
    const seccion = await this.prisma.seccion.findUnique({
      where: { id_seccion },
    });
    if (!seccion) throw new NotFoundException('La sección no existe.');
    return seccion;
  }

  crearSeccion(datos: CrearSeccionDto) {
    return this.escribir((tx) => tx.seccion.create({ data: datos }));
  }

  modificarSeccion(id_seccion: string, datos: ModificarSeccionDto) {
    return this.escribir((tx) =>
      tx.seccion.update({ where: { id_seccion }, data: datos }),
    );
  }

  listarCategorias(
    limite?: number,
    id_seccion?: string,
    administracion = false,
  ) {
    return this.prisma.categoria.findMany({
      where: {
        id_seccion,
        ...(administracion ? {} : { activo: true, seccion: { activo: true } }),
      },
      take: limite,
      orderBy: [
        { orden: 'asc' },
        { nombre_categoria: 'asc' },
        { id_categoria: 'asc' },
      ],
    });
  }

  async consultarCategoria(id_categoria: string) {
    const categoria = await this.prisma.categoria.findUnique({
      where: { id_categoria },
    });
    if (!categoria) throw new NotFoundException('La categoría no existe.');
    return categoria;
  }

  crearCategoria(datos: CrearCategoriaDto) {
    return this.escribir(async (tx) => {
      await this.exigirSeccionActiva(tx, datos.id_seccion);
      return tx.categoria.create({ data: datos });
    });
  }

  modificarCategoria(id_categoria: string, datos: ModificarCategoriaDto) {
    return this.escribir(async (tx) => {
      const categoria = await tx.categoria.findUnique({
        where: { id_categoria },
      });
      if (!categoria) throw new NotFoundException('La categoría no existe.');
      if (datos.activo === true) {
        await this.exigirSeccionActiva(tx, categoria.id_seccion);
      }
      return tx.categoria.update({ where: { id_categoria }, data: datos });
    });
  }

  listarEtiquetas(limite?: number, buscar?: string, administracion = false) {
    return this.prisma.etiqueta.findMany({
      where: {
        ...(administracion ? {} : { activo: true }),
        nombre_normalizado_etiqueta:
          buscar === undefined
            ? undefined
            : {
                contains: normalizarNombreEtiqueta(buscar).toLowerCase(),
              },
      },
      take: limite,
      orderBy: [{ nombre_normalizado_etiqueta: 'asc' }, { id_etiqueta: 'asc' }],
    });
  }

  async consultarEtiqueta(id_etiqueta: string) {
    const etiqueta = await this.prisma.etiqueta.findUnique({
      where: { id_etiqueta },
    });
    if (!etiqueta) throw new NotFoundException('La etiqueta no existe.');
    return etiqueta;
  }

  crearEtiqueta(datos: CrearEtiquetaDto) {
    const nombre = normalizarNombreEtiqueta(datos.nombre_etiqueta);
    return this.escribir((tx) =>
      tx.etiqueta.create({
        data: {
          nombre_etiqueta: nombre,
          nombre_normalizado_etiqueta: nombre.toLowerCase(),
        },
      }),
    );
  }

  modificarEtiqueta(id_etiqueta: string, datos: ModificarEtiquetaDto) {
    const nombre =
      datos.nombre_etiqueta === undefined
        ? undefined
        : normalizarNombreEtiqueta(datos.nombre_etiqueta);
    return this.escribir((tx) =>
      tx.etiqueta.update({
        where: { id_etiqueta },
        data: {
          nombre_etiqueta: nombre,
          nombre_normalizado_etiqueta: nombre?.toLowerCase(),
          activo: datos.activo,
        },
      }),
    );
  }

  private async exigirSeccionActiva(
    tx: Prisma.TransactionClient,
    id_seccion: string,
  ) {
    const seccion = await tx.seccion.findUnique({ where: { id_seccion } });
    if (!seccion) throw new NotFoundException('La sección no existe.');
    if (!seccion.activo)
      throw new ConflictException('Primero activa la sección.');
  }

  private async escribir<T>(
    operacion: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    // La transacción conserva una lectura coherente al crear o reactivar categorías.
    for (let intento = 0; intento < 3; intento++) {
      try {
        return await this.prisma.$transaction(operacion, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError))
          throw error;
        if (error.code === 'P2034') {
          if (intento < 2) continue;
          throw new ConflictException(
            'Hubo otro cambio simultáneo. Intenta de nuevo.',
          );
        }
        if (error.code === 'P2002')
          throw new ConflictException(
            'Ese nombre ya existe en el catálogo correspondiente.',
          );
        if (error.code === 'P2025')
          throw new NotFoundException('El registro no existe.');
        if (error.code === 'P2003')
          throw new ConflictException(
            'La relación del catálogo ya no está disponible.',
          );
        throw error;
      }
    }
    throw new ConflictException('Intenta guardar el cambio de nuevo.');
  }
}
