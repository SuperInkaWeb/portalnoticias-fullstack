import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../base-datos/prisma.service';
import { Prisma, type BannerPublicitario } from '../generado/prisma/client';
import { ZONA_HORARIA_NEGOCIO } from '../zona-horaria';
import {
  ArchivoBannerService,
  carpetaBanner,
  esArchivoBanner,
  validarArchivoBanner,
} from './archivo-banner.service';
import {
  BannerDto,
  espacios,
  ModoPublicidadDto,
  type Ubicacion,
} from './publicidad.dto';

function enlaceHttps(valor?: string | null) {
  if (!valor) return null;
  try {
    const url = new URL(valor);
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function publico(banner: BannerPublicitario) {
  return {
    id: banner.id_banner_publicitario,
    imagen: `/api/publico/publicidad/imagenes/${banner.id_banner_publicitario}?v=${banner.actualizado_en.getTime()}`,
    texto_alternativo: banner.texto_alternativo,
    destino_url: enlaceHttps(banner.destino_url),
  };
}

@Injectable()
export class PublicidadService {
  private readonly logger = new Logger(PublicidadService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly archivos: ArchivoBannerService,
  ) {}

  private async modos(tx: Prisma.TransactionClient) {
    const configurados = await tx.espacioPublicitario.findMany();
    return espacios.map(
      (ubicacion) =>
        configurados.find((e) => e.ubicacion === ubicacion) ?? {
          ubicacion,
          modalidad: 'propia',
          adsense_cliente: null,
          adsense_unidad: null,
        },
    );
  }

  async administrar() {
    const banners = await this.prisma.bannerPublicitario.findMany({
      orderBy: [{ inicio_en: 'desc' }, { id_banner_publicitario: 'asc' }],
    });
    return {
      zona_horaria: ZONA_HORARIA_NEGOCIO,
      espacios: await this.modos(this.prisma),
      banners: banners.map((b) => ({
        ...publico(b),
        imagen: esArchivoBanner(b.identificador_externo)
          ? `/api/administracion/publicidad/imagenes/${b.id_banner_publicitario}?v=${b.actualizado_en.getTime()}`
          : null,
        ubicacion: b.ubicacion,
        nombre_banner: b.nombre_banner,
        inicio_en: b.inicio_en,
        fin_en: b.fin_en,
        activo: b.activo,
        actualizado_en: b.actualizado_en,
        formato: b.formato,
        tamano_bytes: b.tamano_bytes,
      })),
    };
  }

  private escribir<T>(
    actor: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario = ${actor}::uuid FOR UPDATE`;
      const cuenta = await tx.usuario.findFirst({
        where: {
          id_usuario: actor,
          activo: true,
          rol: { codigo: 'superadmin' },
        },
      });
      if (!cuenta)
        throw new ForbiddenException(
          'Solo el Superadmin puede administrar publicidad.',
        );
      // Serializa cambios de espacios y campañas. La restricción de exclusión también protege la tabla.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(1110, 3)`;
      return fn(tx);
    });
  }

  private async auditar(
    tx: Prisma.TransactionClient,
    actor: string,
    accion: string,
    id: string,
    elemento_tipo = 'banner_publicitario',
  ) {
    await tx.eventoHistorial.create({
      data: {
        id_usuario_actor: actor,
        origen: 'usuario',
        accion,
        elemento_tipo,
        id_elemento: id,
      },
    });
  }

  private async banner(tx: Prisma.TransactionClient, id: string) {
    const banner = await tx.bannerPublicitario.findUnique({
      where: { id_banner_publicitario: id },
    });
    if (!banner) throw new NotFoundException('El anuncio no existe.');
    return banner;
  }

  private async sinSolape(
    tx: Prisma.TransactionClient,
    datos: {
      activo: boolean;
      ubicacion: string;
      inicio_en: Date;
      fin_en: Date;
    },
    id?: string,
  ) {
    if (!datos.activo) return;
    if (
      await tx.bannerPublicitario.findFirst({
        where: {
          activo: true,
          ubicacion: datos.ubicacion,
          inicio_en: { lt: datos.fin_en },
          fin_en: { gt: datos.inicio_en },
          ...(id ? { id_banner_publicitario: { not: id } } : {}),
        },
        select: { id_banner_publicitario: true },
      })
    )
      throw new ConflictException(
        'Ya hay una campaña activa que coincide con ese horario y espacio.',
      );
  }

  async guardar(
    actor: string,
    dto: BannerDto,
    archivo?: Express.Multer.File,
    id?: string,
  ) {
    const inicio_en = new Date(dto.inicio_en),
      fin_en = new Date(dto.fin_en);
    if (inicio_en >= fin_en)
      throw new BadRequestException('El fin debe ser posterior al inicio.');
    const destino_url = enlaceHttps(dto.destino_url);
    if (dto.destino_url && !destino_url)
      throw new BadRequestException(
        'El enlace debe usar HTTPS y no incluir credenciales.',
      );
    if (!id && !archivo)
      throw new BadRequestException('Selecciona una imagen para el anuncio.');
    const metadatos = archivo ? await validarArchivoBanner(archivo) : null;
    const datos = {
      nombre_banner: dto.nombre_banner,
      ubicacion: dto.ubicacion,
      texto_alternativo: dto.texto_alternativo,
      destino_url,
      inicio_en,
      fin_en,
    };
    const identificador = metadatos ? carpetaBanner + randomUUID() : null;

    if (identificador && archivo) {
      // Registrar el intento antes de llamar al proveedor. Si falla la escritura, podrá conciliarse.
      await this.escribir(actor, async (tx) => {
        const anterior = id ? await this.banner(tx, id) : null;
        this.comprobarEdicion(dto, anterior);
        await this.sinSolape(
          tx,
          { ...datos, activo: dto.activo ?? anterior?.activo ?? false },
          id,
        );
        await tx.limpiezaBanner.create({
          data: {
            identificador_externo: identificador,
            intentar_desde: new Date(Date.now() + 600_000),
          },
        });
      });
      await this.archivos.subir(identificador, archivo);
    }

    return this.escribir(actor, async (tx) => {
      const anterior = id ? await this.banner(tx, id) : null;
      this.comprobarEdicion(dto, anterior);
      const activo = dto.activo ?? anterior?.activo ?? false;
      await this.sinSolape(tx, { ...datos, activo }, id);
      if (
        activo &&
        !identificador &&
        !esArchivoBanner(anterior?.identificador_externo ?? '')
      )
        throw new BadRequestException(
          'Reemplaza la imagen antigua antes de activar este anuncio.',
        );
      if (identificador) {
        // Si el plazo de carga expiró, el trabajador puede haber retirado este intento.
        const recibo = await tx.limpiezaBanner.deleteMany({
          where: {
            identificador_externo: identificador,
            intentar_desde: { gt: new Date() },
          },
        });
        if (!recibo.count)
          throw new ConflictException(
            'La carga expiró. Selecciona el archivo de nuevo.',
          );
      }
      const imagen =
        metadatos && identificador
          ? { ...metadatos, identificador_externo: identificador }
          : undefined;
      const actualizacion = {
        ...datos,
        activo,
        id_usuario_actualizador: actor,
      };
      const banner = id
        ? await tx.bannerPublicitario.update({
            where: { id_banner_publicitario: id },
            data: { ...actualizacion, ...imagen },
          })
        : await tx.bannerPublicitario.create({
            data: { ...actualizacion, ...imagen! },
          });
      if (imagen && anterior)
        await this.encolarLimpieza(tx, anterior.identificador_externo);
      await this.auditar(
        tx,
        actor,
        id ? 'banner_editado' : 'banner_creado',
        banner.id_banner_publicitario,
      );
      return { id: banner.id_banner_publicitario };
    });
  }

  private comprobarEdicion(
    dto: BannerDto,
    anterior: BannerPublicitario | null,
  ) {
    if (
      anterior &&
      (!dto.actualizado_en ||
        anterior.actualizado_en.getTime() !== Date.parse(dto.actualizado_en))
    )
      throw new ConflictException(
        'El anuncio cambió. Actualiza la lista antes de guardar.',
      );
  }

  cambiarEstado(actor: string, id: string, activo: boolean) {
    return this.escribir(actor, async (tx) => {
      const anterior = await this.banner(tx, id);
      if (anterior.activo === activo) return { id, activo };
      if (
        activo &&
        (!espacios.includes(anterior.ubicacion as Ubicacion) ||
          !esArchivoBanner(anterior.identificador_externo))
      )
        throw new BadRequestException(
          'Actualiza el espacio y la imagen antes de activar este anuncio.',
        );
      await this.sinSolape(tx, { ...anterior, activo }, id);
      await tx.bannerPublicitario.update({
        where: { id_banner_publicitario: id },
        data: { activo, id_usuario_actualizador: actor },
      });
      await this.auditar(
        tx,
        actor,
        activo ? 'banner_activado' : 'banner_desactivado',
        id,
      );
      return { id, activo };
    });
  }

  eliminar(actor: string, id: string, nombre: string) {
    return this.escribir(actor, async (tx) => {
      const anterior = await this.banner(tx, id);
      if (anterior.nombre_banner !== nombre)
        throw new BadRequestException('Escribe el nombre exacto del anuncio.');
      await tx.bannerPublicitario.delete({
        where: { id_banner_publicitario: id },
      });
      await this.encolarLimpieza(tx, anterior.identificador_externo);
      await this.auditar(tx, actor, 'banner_eliminado', id);
      return { eliminado: true };
    });
  }

  configurar(actor: string, ubicacion: string, dto: ModoPublicidadDto) {
    if (!espacios.includes(ubicacion as Ubicacion))
      throw new NotFoundException('El espacio no existe.');
    return this.escribir(actor, async (tx) => {
      const datos = {
        modalidad: dto.modalidad,
        adsense_cliente:
          dto.modalidad === 'adsense' ? dto.adsense_cliente : null,
        adsense_unidad: dto.modalidad === 'adsense' ? dto.adsense_unidad : null,
      };
      const modo = await tx.espacioPublicitario.upsert({
        where: { ubicacion },
        create: { ubicacion, ...datos },
        update: datos,
      });
      await this.auditar(
        tx,
        actor,
        'espacio_publicitario_configurado',
        ubicacion,
        'espacio_publicitario',
      );
      return modo;
    });
  }

  async vigentes(ahora = new Date()) {
    return this.prisma.$transaction(
      async (tx) => {
        const configuracion = await this.modos(tx);
        const disponibles = configuracion.filter(
          (e) => e.modalidad !== 'desactivada',
        );
        const banners = await tx.bannerPublicitario.findMany({
          where: {
            ubicacion: { in: disponibles.map((e) => e.ubicacion) },
            activo: true,
            inicio_en: { lte: new Date(ahora.getTime() + 60_000) },
            fin_en: { gt: ahora },
            identificador_externo: { startsWith: carpetaBanner },
          },
        });
        let siguiente = 60_000;
        const anuncios = disponibles.flatMap<{
          ubicacion: string;
          propio: (ReturnType<typeof publico> & { vigencia_ms: number }) | null;
          adsense: { cliente: string; unidad: string } | null;
        }>((e) => {
          const enEspacio = banners.filter(
            (b) =>
              b.ubicacion === e.ubicacion &&
              esArchivoBanner(b.identificador_externo),
          );
          for (const b of enEspacio) {
            const cambio = b.inicio_en > ahora ? b.inicio_en : b.fin_en;
            siguiente = Math.min(siguiente, cambio.getTime() - ahora.getTime());
          }
          const vigente = enEspacio.find((b) => b.inicio_en <= ahora);
          if (vigente)
            return [
              {
                ubicacion: e.ubicacion,
                propio: {
                  ...publico(vigente),
                  vigencia_ms: vigente.fin_en.getTime() - ahora.getTime(),
                },
                adsense: null,
              },
            ];
          if (
            e.modalidad === 'adsense' &&
            e.adsense_cliente &&
            e.adsense_unidad
          )
            return [
              {
                ubicacion: e.ubicacion,
                propio: null,
                adsense: {
                  cliente: e.adsense_cliente,
                  unidad: e.adsense_unidad,
                },
              },
            ];
          return [];
        });
        return { anuncios, actualizar_en_ms: siguiente };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async imagen(id: string, privada: boolean) {
    const b = await this.banner(this.prisma, id);
    if (!esArchivoBanner(b.identificador_externo))
      throw new NotFoundException('La imagen no está disponible.');
    if (!privada) {
      const ahora = new Date();
      const modo = await this.prisma.espacioPublicitario.findUnique({
        where: { ubicacion: b.ubicacion },
      });
      if (
        !espacios.includes(b.ubicacion as Ubicacion) ||
        !b.activo ||
        b.inicio_en > ahora ||
        b.fin_en <= ahora ||
        modo?.modalidad === 'desactivada'
      )
        throw new NotFoundException('La imagen no está disponible.');
    }
    return {
      buffer: await this.archivos.descargar(b.identificador_externo, b.formato),
      tipo: `image/${b.formato}`,
    };
  }

  private async encolarLimpieza(tx: Prisma.TransactionClient, id: string) {
    if (!esArchivoBanner(id)) return;
    await tx.limpiezaBanner.upsert({
      where: { identificador_externo: id },
      create: { identificador_externo: id, intentar_desde: new Date() },
      update: {},
    });
  }

  async limpiarPendientes() {
    for (let i = 0; i < 5; i++) {
      const procesada = await this.prisma.$transaction(
        async (tx) => {
          const [fila] = await tx.$queryRaw<
            { identificador_externo: string }[]
          >`SELECT identificador_externo FROM limpieza_banner WHERE intentar_desde <= now() ORDER BY intentar_desde LIMIT 1 FOR UPDATE SKIP LOCKED`;
          if (!fila) return false;
          try {
            await this.archivos.limpiar(fila.identificador_externo);
            await tx.limpiezaBanner.delete({ where: fila });
          } catch {
            await tx.limpiezaBanner.update({
              where: fila,
              data: { intentar_desde: new Date(Date.now() + 600_000) },
            });
            this.logger.warn('Una limpieza publicitaria se reintentará.');
          }
          return true;
        },
        { timeout: 20_000 },
      );
      if (!procesada) return;
    }
  }
}
