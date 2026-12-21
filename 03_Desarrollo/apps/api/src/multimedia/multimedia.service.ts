import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../base-datos/prisma.service';
import { CloudinaryService } from './cloudinary.service';
import { CuotasService } from './cuotas.service';
import { validarImagen } from './validar-imagen';
import { OperacionMultimedia, Prisma } from '../generado/prisma/client';
const ESPERA = 10 * 60 * 1000;
@Injectable()
export class MultimediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
    private readonly cuotas: CuotasService,
  ) {}
  private async auditar(
    tx: Prisma.TransactionClient,
    usuario: string,
    accion: string,
    id: string,
  ) {
    await tx.eventoHistorial.create({
      data: {
        id_usuario_actor: usuario,
        origen: 'usuario',
        accion,
        elemento_tipo: 'operacion_multimedia',
        id_elemento: id,
      },
    });
  }
  almacenamiento(id: string) {
    return this.cuotas.resumen(id);
  }
  async subir(
    idUsuario: string,
    archivo: Express.Multer.File | undefined,
    creditoOrigen: string,
    idOperacion: string = randomUUID(),
  ) {
    const credito = creditoOrigen?.trim();
    if (!credito || Array.from(credito).length > 500)
      throw new BadRequestException(
        'El crédito de origen es obligatorio y admite hasta 500 caracteres.',
      );
    const metadatos = await validarImagen(archivo);
    if (!archivo) throw new BadRequestException('Debes adjuntar una imagen.');
    const bytes = BigInt(archivo.buffer.length);
    const huella = createHash('sha256')
      .update(archivo.buffer)
      .update(credito)
      .digest('hex');
    await this.reconciliar(idUsuario);
    const reserva = await this.prisma.$transaction(async (tx) => {
      // Serializa el UUID global antes de reservar saldo de cualquier Editor.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${idOperacion}::uuid::text, 0))`;
      const { cuota, periodo } = await this.cuotas.bloquear(tx, idUsuario);
      const anterior = await tx.operacionMultimedia.findUnique({
        where: { id_operacion: idOperacion },
      });
      if (
        anterior &&
        (anterior.id_usuario !== idUsuario ||
          anterior.tipo !== 'carga' ||
          anterior.huella !== huella)
      )
        throw new ConflictException(
          'La operación ya corresponde a otro archivo o crédito. Selecciona de nuevo la imagen.',
        );
      if (anterior?.estado === 'confirmada')
        return {
          recurso: await tx.recursoMultimedia.findUnique({
            where: { id_recurso_multimedia: anterior.id_recurso! },
          }),
        };
      if (anterior && anterior.estado !== 'fallida')
        throw new ConflictException(
          'La carga anterior sigue en proceso o pendiente de conciliación. No se volverá a cobrar.',
        );
      if (
        periodo.consumo_bytes + periodo.reservado_bytes + bytes >
        cuota.limite_bytes
      )
        throw new ConflictException(
          'La imagen supera el saldo de tu cuota. Consulta Almacenamiento o contacta al Superadmin.',
        );
      await tx.periodoMultimedia.update({
        where: { id_periodo: periodo.id_periodo },
        data: { reservado_bytes: { increment: bytes } },
      });
      const datos = {
        id_usuario: idUsuario,
        id_periodo: periodo.id_periodo,
        tipo: 'carga',
        estado: 'reservada',
        bytes,
        huella,
        identificador_externo: `portal-noticias/editorial/${randomUUID()}`,
        espacio_proveedor: this.cloudinary.espacio,
        entrega_proveedor: 'authenticated',
        vence_en: new Date(Date.now() + ESPERA),
      };
      const operacion = anterior
        ? await tx.operacionMultimedia.update({
            where: {
              id_operacion: idOperacion,
              id_usuario: idUsuario,
              estado: 'fallida',
            },
            data: datos,
          })
        : await tx.operacionMultimedia.create({
            data: { id_operacion: idOperacion, ...datos },
          });
      await this.auditar(tx, idUsuario, 'imagen_carga_reservada', idOperacion);
      return { operacion };
    });
    if ('recurso' in reserva) {
      if (!reserva.recurso)
        throw new ConflictException(
          'La imagen de esta operación ya fue eliminada.',
        );
      return reserva.recurso;
    }
    const op = reserva.operacion;
    try {
      const r = await this.cloudinary.subirImagen(
        archivo.buffer,
        op.identificador_externo,
      );
      const formato = r.format === 'jpg' ? 'jpeg' : r.format;
      if (
        r.public_id !== op.identificador_externo ||
        r.resource_type !== 'image' ||
        formato !== metadatos.formato ||
        r.bytes !== Number(bytes) ||
        r.width !== metadatos.ancho_px ||
        r.height !== metadatos.alto_px ||
        r.type !== 'authenticated'
      )
        throw new BadGatewayException(
          'Cloudinary devolvió metadatos inconsistentes. La carga queda pendiente de conciliación.',
        );
      if (
        !URL.canParse(r.secure_url) ||
        new URL(r.secure_url).protocol !== 'https:' ||
        new URL(r.secure_url).hostname !== 'res.cloudinary.com' ||
        !new URL(r.secure_url).pathname.startsWith(
          `/${this.cloudinary.espacio}/`,
        )
      )
        throw new BadGatewayException(
          'Cloudinary devolvió una ubicación inválida.',
        );
      return await this.prisma.$transaction(async (tx) => {
        await this.cuotas.bloquear(tx, idUsuario);
        const actual = await tx.operacionMultimedia.findUniqueOrThrow({
          where: { id_operacion: idOperacion },
        });
        if (
          actual.id_usuario !== idUsuario ||
          actual.estado !== 'reservada' ||
          actual.identificador_externo !== op.identificador_externo
        )
          throw new ConflictException('La reserva ya no está activa.');
        const recurso = await tx.recursoMultimedia.create({
          data: {
            id_usuario_registrador: idUsuario,
            tipo: 'imagen',
            proveedor: 'cloudinary',
            espacio_proveedor: this.cloudinary.espacio,
            identificador_externo: op.identificador_externo,
            ubicacion: r.secure_url,
            entrega_proveedor: 'authenticated',
            ...metadatos,
            credito_origen: credito,
          },
        });
        await tx.periodoMultimedia.update({
          where: { id_periodo: actual.id_periodo! },
          data: {
            reservado_bytes: { decrement: bytes },
            consumo_bytes: { increment: bytes },
          },
        });
        await tx.operacionMultimedia.update({
          where: { id_operacion: idOperacion },
          data: {
            estado: 'confirmada',
            id_recurso: recurso.id_recurso_multimedia,
          },
        });
        await this.auditar(
          tx,
          idUsuario,
          'imagen_carga_confirmada',
          idOperacion,
        );
        return recurso;
      });
    } catch (error) {
      // No liberar antes de confirmar ausencia física: un timeout remoto puede dejar un archivo.
      await this.prisma.operacionMultimedia.updateMany({
        where: {
          id_operacion: idOperacion,
          id_usuario: idUsuario,
          identificador_externo: op.identificador_externo,
          estado: 'reservada',
        },
        data: {
          estado: 'limpieza_pendiente',
          vence_en: new Date(Date.now() + ESPERA),
        },
      });
      throw error;
    }
  }
  async listar(id: string, pagina: number, limite: number) {
    await this.reconciliar(id);
    return this.prisma.$transaction(
      async (tx) => {
        const where = {
          id_usuario_registrador: id,
          tipo: 'imagen',
          proveedor: 'cloudinary',
          activo: true,
        };
        const total = await tx.recursoMultimedia.count({ where });
        const elementos = await tx.recursoMultimedia.findMany({
          where,
          orderBy: [{ creado_en: 'desc' }, { id_recurso_multimedia: 'asc' }],
          skip: (pagina - 1) * limite,
          take: limite,
        });
        return {
          pagina,
          limite,
          total,
          total_paginas: Math.ceil(total / limite),
          elementos,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async consultar(id: string, recurso: string) {
    const r = await this.prisma.recursoMultimedia.findFirst({
      where: {
        id_recurso_multimedia: recurso,
        id_usuario_registrador: id,
        tipo: 'imagen',
        proveedor: 'cloudinary',
        activo: true,
      },
    });
    if (!r) throw new NotFoundException('La imagen no está disponible.');
    return r;
  }
  async eliminar(usuario: string, id: string, confirmacion: string) {
    const op = await this.prisma.$transaction(async (tx) => {
      await this.cuotas.bloquear(tx, usuario);
      await tx.$queryRaw`SELECT id_recurso_multimedia FROM recurso_multimedia WHERE id_recurso_multimedia = ${id}::uuid FOR UPDATE`;
      const anterior = await tx.operacionMultimedia.findFirst({
        where: { id_usuario: usuario, tipo: 'eliminacion', id_recurso: id },
      });
      if (anterior) return anterior;
      const recurso = await tx.recursoMultimedia.findFirst({
        where: {
          id_recurso_multimedia: id,
          id_usuario_registrador: usuario,
          proveedor: 'cloudinary',
          tipo: 'imagen',
        },
        include: {
          _count: {
            select: { usos: true, firmas: true, creditos_autoria: true },
          },
        },
      });
      if (!recurso)
        throw new NotFoundException('La imagen no está disponible.');
      if (confirmacion !== id)
        throw new BadRequestException(
          'Confirma el identificador de la imagen para eliminarla.',
        );
      if (
        recurso._count.usos ||
        recurso._count.firmas ||
        recurso._count.creditos_autoria ||
        (await tx.versionNoticia.count({
          where: {
            OR: [
              { cuerpo_html: { contains: id } },
              ...(recurso.ubicacion
                ? [{ cuerpo_html: { contains: recurso.ubicacion } }]
                : []),
            ],
          },
        }))
      )
        throw new ConflictException(
          'La imagen mantiene referencias en noticias, versiones o firmas. No se puede eliminar.',
        );
      const carga = await tx.operacionMultimedia.findFirst({
        where: { tipo: 'carga', id_recurso: id, estado: 'confirmada' },
      });
      await tx.recursoMultimedia.update({
        where: { id_recurso_multimedia: id },
        data: { activo: false },
      });
      return tx.operacionMultimedia.create({
        data: {
          id_operacion: randomUUID(),
          id_usuario: usuario,
          id_recurso: id,
          id_periodo: carga?.id_periodo,
          tipo: 'eliminacion',
          estado: 'eliminando',
          bytes: BigInt(recurso.tamano_bytes ?? 0),
          identificador_externo: recurso.identificador_externo,
          espacio_proveedor: recurso.espacio_proveedor,
          entrega_proveedor: recurso.entrega_proveedor,
          vence_en: new Date(),
        },
      });
    });
    if (op.estado === 'eliminada') return { eliminado: true };
    if (!(await this.limpiar(op)))
      throw new BadGatewayException(
        'El proveedor no confirmó la eliminación. No se ha devuelto cuota; se reintentará al consultar tu biblioteca.',
      );
    return { eliminado: true };
  }
  async reconciliar(usuario?: string, ahora = new Date()) {
    const pendientes = await this.prisma.operacionMultimedia.findMany({
      where: {
        ...(usuario ? { id_usuario: usuario } : {}),
        estado: { in: ['reservada', 'limpieza_pendiente', 'eliminando'] },
        vence_en: { lte: ahora },
      },
      orderBy: { vence_en: 'asc' },
      take: 20,
    });
    let resueltas = 0;
    for (const op of pendientes) if (await this.limpiar(op)) resueltas++;
    return { revisadas: pendientes.length, resueltas };
  }
  private async limpiar(op: OperacionMultimedia) {
    // Reclamo persistente: otra instancia no puede acreditar ni limpiar dos veces en paralelo.
    const venceReclamo = new Date(Date.now() + ESPERA);
    const reclamo = await this.prisma.operacionMultimedia.updateMany({
      where: {
        id_operacion: op.id_operacion,
        identificador_externo: op.identificador_externo,
        estado: { in: ['reservada', 'limpieza_pendiente', 'eliminando'] },
        vence_en: { lte: new Date() },
      },
      data: {
        vence_en: venceReclamo,
        ...(op.tipo === 'carga' ? { estado: 'limpieza_pendiente' } : {}),
      },
    });
    if (!reclamo.count) return false;
    if (op.espacio_proveedor !== this.cloudinary.espacio) return false;
    try {
      await this.cloudinary.eliminarCargaReciente(
        op.identificador_externo,
        op.entrega_proveedor === 'upload' ? 'upload' : 'authenticated',
      );
    } catch {
      return false;
    }
    await this.prisma.$transaction(async (tx) => {
      const { periodo } = await this.cuotas.bloquear(tx, op.id_usuario);
      const actual = await tx.operacionMultimedia.findUniqueOrThrow({
        where: { id_operacion: op.id_operacion },
      });
      if (
        actual.identificador_externo !== op.identificador_externo ||
        actual.vence_en.getTime() !== venceReclamo.getTime() ||
        ['fallida', 'eliminada', 'confirmada'].includes(actual.estado)
      )
        return;
      if (op.tipo === 'carga') {
        await tx.periodoMultimedia.update({
          where: { id_periodo: actual.id_periodo! },
          data: { reservado_bytes: { decrement: actual.bytes } },
        });
        await tx.operacionMultimedia.update({
          where: { id_operacion: op.id_operacion },
          data: { estado: 'fallida' },
        });
      } else {
        await tx.recursoMultimedia.deleteMany({
          where: { id_recurso_multimedia: actual.id_recurso!, activo: false },
        });
        if (actual.id_periodo === periodo.id_periodo)
          await tx.periodoMultimedia.update({
            where: { id_periodo: periodo.id_periodo },
            data: { consumo_bytes: { decrement: actual.bytes } },
          });
        await tx.operacionMultimedia.update({
          where: { id_operacion: op.id_operacion },
          data: { estado: 'eliminada' },
        });
      }
      await this.auditar(
        tx,
        op.id_usuario,
        op.tipo === 'carga' ? 'imagen_carga_limpiada' : 'imagen_eliminada',
        op.id_operacion,
      );
    });
    return true;
  }
}
