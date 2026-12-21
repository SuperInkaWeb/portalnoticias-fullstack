import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../base-datos/prisma.service';
import { Prisma } from '../generado/prisma/client';
import type {
  CrearBorradorDto,
  ModificarBorradorDto,
  ListarBorradoresDto,
} from './dto/borrador.dto';
import type { GuardarImagenesVersionDto } from './dto/imagenes-version.dto';
import type { CrearFirmaEditorialDto } from './dto/firma-editorial.dto';
import { analizarCuerpo, sanearCuerpo } from './contenido-html';
import { YoutubeService } from './youtube.service';
import { normalizarYoutube } from './youtube';
import { erroresPropuesta } from './propuesta-editorial';
import { contarPalabras } from './palabras';
import {
  portadaCompatible,
  MAXIMO_IMAGEN_BYTES,
} from '../multimedia/limites-multimedia';

const ESTADOS_EDITABLES = ['borrador', 'devuelta'];
export const DETALLE = {
  versiones: {
    orderBy: { numero: 'desc' },
    take: 1,
    include: {
      revisiones: {
        orderBy: [{ decidida_en: 'desc' }, { id_revision_editorial: 'desc' }],
        take: 1,
        select: {
          decision: true,
          observaciones: true,
          decidida_en: true,
          supervisor: { select: { nombre_usuario: true } },
        },
      },
      autores: { orderBy: { posicion: 'asc' } },
      etiquetas: {
        include: { etiqueta: true },
        orderBy: { id_etiqueta: 'asc' },
      },
      usos_multimedia: {
        include: { recurso: true },
        orderBy: [
          { funcion: 'asc' },
          { orden: 'asc' },
          { id_uso_recurso_version: 'asc' },
        ],
      },
    },
  },
} satisfies Prisma.NoticiaInclude;
export const DETALLE_ADMIN = {
  ...DETALLE,
  versiones: {
    ...DETALLE.versiones,
    where: { estado_trabajo: { in: ['pendiente_aprobacion', 'cerrada'] } },
  },
} satisfies Prisma.NoticiaInclude;
export type NoticiaConVersion = Prisma.NoticiaGetPayload<{
  include: typeof DETALLE;
}>;

const BORRADOR_ELIMINABLE = {
  estado_publicacion: { notIn: ['publicada', 'programada'] },
  versiones: { none: { estado_trabajo: 'pendiente_aprobacion' } },
  programaciones: { none: { estado: 'pendiente' } },
} satisfies Prisma.NoticiaWhereInput;

@Injectable()
export class NoticiasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly youtube: YoutubeService,
  ) {}

  listarFirmas() {
    return this.prisma.firmaEditorial.findMany({
      where: { activo: true },
      orderBy: [{ nombre_publico_firma: 'asc' }, { id_firma_editorial: 'asc' }],
    });
  }

  crearFirma(id_editor: string, datos: CrearFirmaEditorialDto) {
    return this.escribir(id_editor, async (tx) => {
      const firma = await tx.firmaEditorial.create({ data: datos });
      await tx.eventoHistorial.create({
        data: {
          id_usuario_actor: id_editor,
          origen: 'usuario',
          accion: 'firma_editorial_creada',
          elemento_tipo: 'firma_editorial',
          id_elemento: firma.id_firma_editorial,
        },
      });
      return firma;
    });
  }

  async crear(id_editor: string, datos: CrearBorradorDto) {
    return this.escribir(id_editor, async (tx) => {
      const [conteo] = await tx.$queryRaw<{ total: number }[]>(Prisma.sql`
        SELECT count(*)::int AS total ${this.origenBorradores(id_editor)}
      `);
      if (conteo.total >= 5)
        throw new ConflictException('Ya tienes cinco borradores activos.');
      const slug = await this.reservarSlug(tx, datos.titulo);
      const noticia = await tx.noticia.create({
        data: {
          id_usuario_editor: id_editor,
          slug,
          versiones: {
            create: { numero: 1, titulo: datos.titulo, formato: datos.formato },
          },
        },
        include: DETALLE,
      });
      await this.registrarEvento(
        tx,
        id_editor,
        noticia.id_noticia,
        noticia.versiones[0].id_version_noticia,
        'borrador_creado',
      );
      return noticia;
    });
  }

  listar(
    id_editor: string,
    pagina: number,
    limite: number,
    filtros: ListarBorradoresDto = {},
    soloEditables = true,
    papelera = false,
    administracion = false,
  ) {
    const origen = this.origenBorradores(
      id_editor,
      filtros,
      soloEditables,
      papelera,
      administracion,
    );
    return this.prisma.$transaction(
      async (tx) => {
        const [conteo] = await tx.$queryRaw<{ total: number }[]>(
          Prisma.sql`SELECT count(*)::int AS total ${origen}`,
        );
        const ids = await tx.$queryRaw<{ id_noticia: string }[]>(Prisma.sql`
          SELECT n.id_noticia ${origen}
          ORDER BY n.actualizada_en DESC, n.id_noticia ASC
          LIMIT ${limite} OFFSET ${(pagina - 1) * limite}
        `);
        const elementos = await tx.noticia.findMany({
          where: { id_noticia: { in: ids.map((n) => n.id_noticia) } },
          include: {
            ...(administracion ? DETALLE_ADMIN : DETALLE),
            editor: {
              select: {
                nombre_usuario: true,
                supervisor_asignado: { select: { nombre_usuario: true } },
              },
            },
          },
          orderBy: [{ actualizada_en: 'desc' }, { id_noticia: 'asc' }],
        });
        const [resumen] = await tx.$queryRaw<
          {
            total: number;
            borradores: number;
            en_revision: number;
            por_corregir: number;
            publicadas: number;
          }[]
        >(Prisma.sql`
          SELECT count(*)::int AS total,
            count(*) FILTER (WHERE v.estado_trabajo = 'borrador')::int AS borradores,
            count(*) FILTER (WHERE v.estado_trabajo = 'pendiente_aprobacion')::int AS en_revision,
            count(*) FILTER (WHERE v.estado_trabajo = 'devuelta')::int AS por_corregir,
            count(*) FILTER (WHERE n.estado_publicacion = 'publicada')::int AS publicadas
          ${this.origenBorradores(id_editor, {}, false, papelera, administracion)}
        `);
        const eliminables = papelera
          ? await tx.noticia.findMany({
              where: {
                ...BORRADOR_ELIMINABLE,
                id_noticia: { in: ids.map((n) => n.id_noticia) },
              },
              select: { id_noticia: true },
            })
          : [];
        const idsEliminables = new Set(eliminables.map((n) => n.id_noticia));
        return {
          pagina,
          limite,
          total: conteo.total,
          total_paginas: Math.ceil(conteo.total / limite),
          elementos: papelera
            ? elementos.map((n) => ({
                ...n,
                puede_eliminar_definitivamente: idsEliminables.has(
                  n.id_noticia,
                ),
              }))
            : elementos,
          resumen,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private origenBorradores(
    id_editor: string,
    filtros: ListarBorradoresDto = {},
    soloEditables = true,
    papelera = false,
    administracion = false,
  ) {
    const busqueda = filtros.buscar?.replace(/[\\%_]/g, '\\$&');
    return Prisma.sql`
      FROM noticia n
      JOIN LATERAL (
        SELECT titulo, estado_trabajo FROM version_noticia
        WHERE id_noticia = n.id_noticia ${administracion ? Prisma.sql`AND estado_trabajo IN ('pendiente_aprobacion', 'cerrada')` : Prisma.empty} ORDER BY numero DESC LIMIT 1
      ) v ON true
      WHERE ${administracion ? Prisma.sql`true` : Prisma.sql`n.id_usuario_editor = ${id_editor}::uuid`}
        AND n.enviada_papelera_en IS ${papelera ? Prisma.sql`NOT NULL` : Prisma.sql`NULL`}
        ${soloEditables ? Prisma.sql`AND v.estado_trabajo IN ('borrador', 'devuelta')` : Prisma.empty}
        ${filtros.estado_trabajo === undefined ? Prisma.empty : Prisma.sql`AND v.estado_trabajo = ${filtros.estado_trabajo}`}
        ${busqueda === undefined ? Prisma.empty : Prisma.sql`AND v.titulo ILIKE ${'%' + busqueda + '%'}`}
    `;
  }

  private async reservarSlug(tx: Prisma.TransactionClient, titulo: string) {
    // Todas las altas y futuros cambios de slug deben compartir este bloqueo.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(1110, 1)`;
    const base =
      titulo
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'noticia-' + randomUUID();
    let slug = base;
    let sufijo = 2;
    while (
      (await tx.noticia.findUnique({
        where: { slug },
        select: { id_noticia: true },
      })) ||
      (await tx.redireccionNoticia.findUnique({
        where: { slug_anterior: slug },
        select: { id_redireccion_noticia: true },
      }))
    ) {
      slug = base + '-' + sufijo++;
    }
    return slug;
  }

  async consultar(id_editor: string, id_noticia: string) {
    const noticia = await this.prisma.noticia.findFirst({
      where: {
        id_noticia,
        id_usuario_editor: id_editor,
        enviada_papelera_en: null,
      },
      include: DETALLE,
    });
    if (!noticia)
      throw new NotFoundException('La noticia no existe o no está disponible.');
    return noticia;
  }

  async consultarPapelera(id_editor: string, id_noticia: string) {
    const noticia = await this.prisma.noticia.findFirst({
      where: {
        id_noticia,
        id_usuario_editor: id_editor,
        enviada_papelera_en: { not: null },
      },
      include: DETALLE,
    });
    if (!noticia)
      throw new NotFoundException('El tema no está disponible en tu Papelera.');
    return noticia;
  }

  enviarPapelera(
    id_editor: string,
    id_noticia: string,
    id_version: string,
    titulo_confirmacion: string,
    administracion = false,
  ) {
    return this.escribir(
      id_editor,
      async (tx) => {
        const propias = await tx.$queryRaw<{ id_noticia: string }[]>`
        SELECT id_noticia FROM noticia WHERE id_noticia = ${id_noticia}::uuid
          AND (${administracion} OR id_usuario_editor = ${id_editor}::uuid) FOR UPDATE
      `;
        if (!propias.length)
          throw new NotFoundException(
            'La noticia no existe o no está disponible.',
          );
        const noticia = await tx.noticia.findUniqueOrThrow({
          where: { id_noticia },
          include: administracion ? DETALLE_ADMIN : DETALLE,
        });
        const version = noticia.versiones[0];
        if (version?.id_version_noticia !== id_version)
          throw new ConflictException(
            'La versión cambió. Actualiza tus temas antes de continuar.',
          );
        if (titulo_confirmacion !== version.titulo)
          throw new BadRequestException(
            'Escribe exactamente el título del tema para confirmar.',
          );
        if (noticia.enviada_papelera_en)
          return {
            id_noticia,
            enviada_papelera_en: noticia.enviada_papelera_en,
          };
        if (
          ['publicada', 'programada'].includes(noticia.estado_publicacion) ||
          version.estado_trabajo === 'pendiente_aprobacion' ||
          (await tx.programacionPublicacion.count({
            where: { id_noticia, estado: 'pendiente' },
          }))
        ) {
          throw new ConflictException(
            'No puedes enviar a Papelera una noticia publicada, programada o pendiente de revisión.',
          );
        }
        // El mismo cupo para el Editor y para la administración global.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('papelera:' || ${noticia.id_usuario_editor}::text, 0))`;
        const ultimaTrabajo = await tx.versionNoticia.findFirstOrThrow({
          where: { id_noticia },
          orderBy: { numero: 'desc' },
          select: { estado_trabajo: true },
        });
        if (ESTADOS_EDITABLES.includes(ultimaTrabajo.estado_trabajo)) {
          const [cupo] = await tx.$queryRaw<{ total: number }[]>`
            SELECT count(*)::int AS total FROM noticia n JOIN LATERAL (
              SELECT estado_trabajo FROM version_noticia WHERE id_noticia = n.id_noticia ORDER BY numero DESC LIMIT 1
            ) v ON true WHERE n.id_usuario_editor = ${noticia.id_usuario_editor}::uuid
              AND n.enviada_papelera_en IS NOT NULL AND v.estado_trabajo IN ('borrador', 'devuelta')
          `;
          if (cupo.total >= 10)
            throw new ConflictException(
              'La Papelera de este Editor ya tiene diez borradores. Restaura o elimina alguno antes de añadir otro. Los temas cerrados no tienen límite.',
            );
        }
        const enviada_papelera_en = new Date();
        await tx.noticia.update({
          where: { id_noticia },
          data: { enviada_papelera_en },
        });
        const destinatarios = await tx.solicitudEditorial.findMany({
          where: { id_noticia, estado: 'pendiente' },
          select: {
            id_usuario_solicitante: true,
            id_solicitud_editorial: true,
          },
        });
        const solicitudes = await tx.solicitudEditorial.updateMany({
          where: { id_noticia, estado: 'pendiente' },
          data: {
            estado: 'cancelada',
            cerrada_en: enviada_papelera_en,
            resolucion: 'La noticia se envió a Papelera.',
          },
        });
        if (destinatarios.length)
          await tx.notificacion.createMany({
            data: destinatarios.map((s) => ({
              id_usuario_destinatario: s.id_usuario_solicitante,
              id_solicitud_editorial: s.id_solicitud_editorial,
              id_noticia,
              tipo: 'solicitud_editorial_cancelada',
              mensaje:
                'Tu solicitud se canceló al enviar la noticia a Papelera.',
            })),
          });
        await tx.eventoHistorial.create({
          data: {
            id_usuario_actor: id_editor,
            id_noticia,
            id_version_noticia: id_version,
            origen: 'usuario',
            accion: 'noticia_enviada_papelera',
            detalle: {
              estado_publicacion_conservado: noticia.estado_publicacion,
              solicitudes_canceladas: solicitudes.count,
            },
          },
        });
        return { id_noticia, enviada_papelera_en };
      },
      administracion,
    );
  }

  private async confirmarPapelera(
    tx: Prisma.TransactionClient,
    id_editor: string,
    id_noticia: string,
    id_version: string,
    titulo: string,
    administracion = false,
  ) {
    const propias = await tx.$queryRaw<{ id_noticia: string }[]>`
      SELECT id_noticia FROM noticia WHERE id_noticia = ${id_noticia}::uuid AND (${administracion} OR id_usuario_editor = ${id_editor}::uuid) FOR UPDATE
    `;
    if (!propias.length)
      throw new NotFoundException('El tema no está disponible en tu Papelera.');
    const noticia = await tx.noticia.findUniqueOrThrow({
      where: { id_noticia },
      include: administracion ? DETALLE_ADMIN : DETALLE,
    });
    const version = noticia.versiones[0];
    if (!noticia.enviada_papelera_en)
      throw new ConflictException(
        'El tema ya no está en Papelera. Actualiza el listado.',
      );
    if (!version || version.id_version_noticia !== id_version)
      throw new ConflictException(
        'La versión cambió. Actualiza la Papelera antes de continuar.',
      );
    if (titulo !== version.titulo)
      throw new BadRequestException(
        'Escribe exactamente el título del tema para confirmar.',
      );
    if (
      ['publicada', 'programada'].includes(noticia.estado_publicacion) ||
      version.estado_trabajo === 'pendiente_aprobacion' ||
      (await tx.programacionPublicacion.count({
        where: { id_noticia, estado: 'pendiente' },
      }))
    )
      throw new ConflictException(
        'El tema tiene actividad editorial pendiente y no admite esta operación.',
      );
    return { noticia, version };
  }

  async exigirCupoBorrador(tx: Prisma.TransactionClient, id_editor: string) {
    const [conteo] = await tx.$queryRaw<{ total: number }[]>(
      Prisma.sql`SELECT count(*)::int AS total ${this.origenBorradores(id_editor)}`,
    );
    if (conteo.total >= 5)
      throw new ConflictException(
        'Ya tienes cinco borradores activos. Libera un cupo antes de abrir otro.',
      );
  }

  copiarComoBorrador(
    tx: Prisma.TransactionClient,
    noticia: NoticiaConVersion,
    version: NoticiaConVersion['versiones'][number],
    numero: number,
  ) {
    const id_noticia = noticia.id_noticia;
    return tx.versionNoticia.create({
      data: {
        id_noticia,
        numero,
        titulo: version.titulo,
        antetitulo: version.antetitulo,
        resumen_breve: version.resumen_breve,
        cuerpo_html: version.cuerpo_html,
        formato: version.formato,
        id_seccion: version.id_seccion,
        id_categoria: version.id_categoria,
        fecha_hecho: version.fecha_hecho,
        fuentes: version.fuentes,
        estado_trabajo: 'borrador',
        mostrar_portada_en_tarjeta: version.mostrar_portada_en_tarjeta,
        autores: {
          create: version.autores.map((a) => ({
            id_firma_editorial: a.id_firma_editorial,
            posicion: a.posicion,
            nombre_publico_autor: a.nombre_publico_autor,
            biografia: a.biografia,
            id_recurso_foto: a.id_recurso_foto,
          })),
        },
        etiquetas: {
          create: version.etiquetas.map((e) => ({
            id_etiqueta: e.id_etiqueta,
          })),
        },
        usos_multimedia: {
          create: version.usos_multimedia.map((u) => ({
            id_recurso_multimedia: u.id_recurso_multimedia,
            funcion: u.funcion,
            orden: u.orden,
            texto_alternativo: u.texto_alternativo,
            credito: u.credito,
            pie: u.pie,
          })),
        },
      },
    });
  }

  restaurar(
    id_editor: string,
    id_noticia: string,
    id_version: string,
    titulo: string,
  ) {
    return this.escribir(id_editor, async (tx) => {
      const { noticia, version } = await this.confirmarPapelera(
        tx,
        id_editor,
        id_noticia,
        id_version,
        titulo,
      );
      await this.exigirCupoBorrador(tx, id_editor);
      let id_borrador = version.id_version_noticia;
      if (
        !ESTADOS_EDITABLES.includes(version.estado_trabajo) ||
        noticia.id_version_publica === id_borrador
      ) {
        const nuevo = await this.copiarComoBorrador(
          tx,
          noticia,
          version,
          version.numero + 1,
        );
        id_borrador = nuevo.id_version_noticia;
      }
      await tx.noticia.update({
        where: { id_noticia },
        data: { enviada_papelera_en: null },
      });
      await tx.eventoHistorial.create({
        data: {
          id_usuario_actor: id_editor,
          id_noticia,
          id_version_noticia: id_borrador,
          origen: 'usuario',
          accion: 'noticia_restaurada',
          detalle: {
            id_version_origen: id_version,
            nuevo_borrador: id_borrador !== id_version,
            estado_publicacion_conservado: noticia.estado_publicacion,
          },
        },
      });
      return { id_noticia, id_version_noticia: id_borrador };
    });
  }

  eliminarDefinitivamente(
    id_editor: string,
    id_noticia: string,
    id_version: string,
    titulo: string,
    administracion = false,
  ) {
    return this.escribir(
      id_editor,
      async (tx) => {
        const { noticia } = await this.confirmarPapelera(
          tx,
          id_editor,
          id_noticia,
          id_version,
          titulo,
          administracion,
        );
        const elegible = await tx.noticia.findFirst({
          where: { ...BORRADOR_ELIMINABLE, id_noticia },
          select: { id_noticia: true },
        });
        if (!elegible)
          throw new ConflictException(
            'La noticia tiene actividad pendiente y no puede eliminarse definitivamente.',
          );
        // La auditoría nueva conserva únicamente identificadores y actor; se purgan
        // eventos y copias editoriales que podrían contener texto de la noticia.
        await tx.eventoHistorial.deleteMany({
          where: { OR: [{ id_noticia }, { version: { id_noticia } }] },
        });
        await tx.notificacion.deleteMany({
          where: {
            OR: [
              { id_noticia },
              { revision: { version: { id_noticia } } },
              { solicitud: { id_noticia } },
            ],
          },
        });
        await tx.solicitudEditorial.deleteMany({ where: { id_noticia } });
        await tx.programacionPublicacion.deleteMany({ where: { id_noticia } });
        await tx.noticiaDestacada.deleteMany({ where: { id_noticia } });
        await tx.redireccionNoticia.deleteMany({ where: { id_noticia } });
        await tx.revisionEditorial.deleteMany({
          where: { version: { id_noticia } },
        });
        await tx.noticia.update({
          where: { id_noticia },
          data: { id_version_publica: null },
        });
        const version = { id_noticia };
        await tx.versionAutor.deleteMany({ where: { version } });
        await tx.versionEtiqueta.deleteMany({ where: { version } });
        await tx.usoRecursoVersion.deleteMany({ where: { version } });
        await tx.versionNoticia.deleteMany({ where: { id_noticia } });
        await tx.noticia.delete({ where: { id_noticia } });
        await tx.eventoHistorial.create({
          data: {
            id_usuario_actor: id_editor,
            origen: 'usuario',
            accion: 'noticia_eliminada_definitivamente',
            elemento_tipo: 'noticia_eliminada',
            id_elemento: id_noticia,
            detalle: {
              id_editor: noticia.id_usuario_editor,
            },
          },
        });
        return { id_noticia, eliminado: true };
      },
      administracion,
    );
  }

  async modificar(
    id_editor: string,
    id_noticia: string,
    datos: ModificarBorradorDto,
  ) {
    // Autorizar la noticia antes de consultar proveedores externos; se revalida al escribir.
    await this.consultar(id_editor, id_noticia);
    const cuerpo =
      datos.cuerpo_html === undefined
        ? undefined
        : datos.cuerpo_html === null
          ? null
          : sanearCuerpo(datos.cuerpo_html);
    const principal = datos.video_youtube_url
      ? await this.youtube.verificar(datos.video_youtube_url)
      : undefined;
    const urlsCuerpo = [
      ...new Set(
        analizarCuerpo(cuerpo ?? null).videos.map(
          (url) => normalizarYoutube(url).url,
        ),
      ),
    ];
    if (urlsCuerpo.length > 10)
      throw new BadRequestException(
        'El cuerpo admite hasta diez vídeos de YouTube distintos.',
      );
    // La red se consulta antes de tomar bloqueos de escritura en PostgreSQL.
    const complementarios = await Promise.all(
      urlsCuerpo.map((url) => this.youtube.verificar(url)),
    );
    return this.escribir(id_editor, async (tx) => {
      const { noticia, version } = await this.versionEditable(
        tx,
        id_editor,
        id_noticia,
      );

      const formato =
        datos.formato === undefined ? version.formato : datos.formato;
      if (principal && formato !== 'video')
        throw new BadRequestException(
          'El vídeo principal requiere el formato video.',
        );

      const id_seccion =
        datos.id_seccion === undefined ? version.id_seccion : datos.id_seccion;
      if (
        datos.formato !== undefined &&
        datos.formato !== version.formato &&
        (version.estado_trabajo !== 'borrador' ||
          noticia.id_version_publica !== null)
      ) {
        throw new ConflictException(
          'El formato solo puede cambiarse en un borrador inicial.',
        );
      }
      const id_categoria =
        datos.id_categoria === undefined
          ? version.id_categoria
          : datos.id_categoria;
      if (id_categoria && !id_seccion)
        throw new BadRequestException('La categoría requiere una sección.');
      if (
        id_seccion !== version.id_seccion ||
        id_categoria !== version.id_categoria
      ) {
        if (
          id_seccion &&
          !(await tx.seccion.findFirst({ where: { id_seccion, activo: true } }))
        ) {
          throw new BadRequestException('Selecciona una sección activa.');
        }
        if (
          id_categoria &&
          !(await tx.categoria.findFirst({
            where: { id_categoria, id_seccion: id_seccion!, activo: true },
          }))
        ) {
          throw new BadRequestException(
            'Selecciona una categoría activa de esa sección.',
          );
        }
      }

      if (cuerpo) {
        const imagenesCuerpo = analizarCuerpo(cuerpo).imagenes;
        const idsCuerpo = [
          ...new Set(
            imagenesCuerpo
              .flatMap((i) => [
                i.id,
                i.src.match(/\/imagenes\/([0-9a-f-]{36})/i)?.[1],
              ])
              .filter(
                (id): id is string =>
                  !!id &&
                  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                    id,
                  ),
              ),
          ),
        ];
        const urlsCuerpoImagen = imagenesCuerpo
          .map((i) => i.src)
          .filter((src) => src.startsWith('https://res.cloudinary.com/'));
        if (idsCuerpo.length || urlsCuerpoImagen.length) {
          const encontrados = await tx.$queryRaw<
            { id_recurso_multimedia: string; activo: boolean }[]
          >`SELECT id_recurso_multimedia, activo FROM recurso_multimedia WHERE ${idsCuerpo.length ? Prisma.sql`id_recurso_multimedia IN (${Prisma.join(idsCuerpo.map((id) => Prisma.sql`${id}::uuid`))})` : Prisma.sql`false`} OR ${urlsCuerpoImagen.length ? Prisma.sql`ubicacion IN (${Prisma.join(urlsCuerpoImagen)})` : Prisma.sql`false`} ORDER BY id_recurso_multimedia FOR SHARE`;
          if (
            encontrados.some((r) => !r.activo) ||
            idsCuerpo.some(
              (id) => !encontrados.some((r) => r.id_recurso_multimedia === id),
            )
          )
            throw new ConflictException(
              'Una imagen del cuerpo ya no está disponible. Actualiza la biblioteca.',
            );
        }
      }
      await tx.versionNoticia.update({
        where: { id_version_noticia: version.id_version_noticia },
        data: {
          titulo: datos.titulo,
          antetitulo: datos.antetitulo,
          resumen_breve: datos.resumen_breve,
          cuerpo_html: cuerpo,
          fuentes: datos.fuentes,
          formato: datos.formato,
          id_seccion,
          id_categoria,
          modalidad_propuesta: datos.modalidad_propuesta,
          publicacion_propuesta_en:
            datos.publicacion_propuesta_en === undefined
              ? undefined
              : datos.publicacion_propuesta_en === null
                ? null
                : new Date(datos.publicacion_propuesta_en),
          retiro_propuesto_en:
            datos.retiro_propuesto_en === undefined
              ? undefined
              : datos.retiro_propuesto_en === null
                ? null
                : new Date(datos.retiro_propuesto_en),
          destacado_propuesto: datos.destacado_propuesto,
          mostrar_portada_en_tarjeta: datos.mostrar_portada_en_tarjeta,
          fecha_hecho:
            datos.fecha_hecho === undefined
              ? undefined
              : datos.fecha_hecho === null
                ? null
                : new Date(datos.fecha_hecho + 'T00:00:00Z'),
        },
      });
      const idVersion = version.id_version_noticia;
      if (datos.id_etiquetas !== undefined) {
        const etiquetas = await tx.etiqueta.findMany({
          where: { id_etiqueta: { in: datos.id_etiquetas }, activo: true },
        });
        if (etiquetas.length !== datos.id_etiquetas.length)
          throw new BadRequestException('Selecciona etiquetas activas.');
        await tx.versionEtiqueta.deleteMany({
          where: { id_version_noticia: idVersion },
        });
        await tx.versionEtiqueta.createMany({
          data: datos.id_etiquetas.map((id_etiqueta) => ({
            id_version_noticia: idVersion,
            id_etiqueta,
          })),
        });
      }
      if (datos.video_youtube_url !== undefined) {
        await tx.usoRecursoVersion.deleteMany({
          where: { id_version_noticia: idVersion, funcion: 'video_principal' },
        });
        if (principal) {
          const recurso = await this.recursoYoutube(tx, id_editor, principal);
          await tx.usoRecursoVersion.create({
            data: {
              id_version_noticia: idVersion,
              id_recurso_multimedia: recurso.id_recurso_multimedia,
              funcion: 'video_principal',
            },
          });
        }
      }
      if (cuerpo !== undefined) {
        await tx.usoRecursoVersion.deleteMany({
          where: {
            id_version_noticia: idVersion,
            funcion: 'contenido',
            recurso: { tipo: 'video' },
          },
        });
        for (const video of complementarios) {
          const recurso = await this.recursoYoutube(tx, id_editor, video);
          await tx.usoRecursoVersion.create({
            data: {
              id_version_noticia: idVersion,
              id_recurso_multimedia: recurso.id_recurso_multimedia,
              funcion: 'contenido',
            },
          });
        }
      }
      if (datos.video_youtube_url === undefined && formato !== 'video') {
        // Mantener el vídeo previo como complemento al cambiar de formato.
        const anteriores = await tx.usoRecursoVersion.findMany({
          where: { id_version_noticia: idVersion, funcion: 'video_principal' },
        });
        for (const uso of anteriores) {
          const yaExiste = await tx.usoRecursoVersion.findFirst({
            where: {
              id_version_noticia: idVersion,
              funcion: 'contenido',
              id_recurso_multimedia: uso.id_recurso_multimedia,
            },
          });
          if (yaExiste)
            await tx.usoRecursoVersion.delete({
              where: { id_uso_recurso_version: uso.id_uso_recurso_version },
            });
          else
            await tx.usoRecursoVersion.update({
              where: { id_uso_recurso_version: uso.id_uso_recurso_version },
              data: { funcion: 'contenido' },
            });
        }
      }
      if (datos.id_firmas_autoras !== undefined) {
        const firmas = await tx.firmaEditorial.findMany({
          where: {
            id_firma_editorial: { in: datos.id_firmas_autoras },
            activo: true,
          },
        });
        if (firmas.length !== datos.id_firmas_autoras.length) {
          throw new BadRequestException(
            'Selecciona firmas editoriales activas.',
          );
        }
        await tx.versionAutor.deleteMany({
          where: { id_version_noticia: version.id_version_noticia },
        });
        for (const [
          indice,
          id_firma_editorial,
        ] of datos.id_firmas_autoras.entries()) {
          const firma = firmas.find(
            (f) => f.id_firma_editorial === id_firma_editorial,
          )!;
          await tx.versionAutor.create({
            data: {
              id_version_noticia: version.id_version_noticia,
              id_firma_editorial,
              posicion: indice + 1,
              nombre_publico_autor: firma.nombre_publico_firma,
              biografia: firma.biografia,
              id_recurso_foto: firma.id_recurso_foto,
            },
          });
        }
      }
      await tx.noticia.update({
        where: { id_noticia },
        data: { actualizada_en: new Date() },
      });
      await this.registrarEvento(
        tx,
        id_editor,
        id_noticia,
        version.id_version_noticia,
        'borrador_guardado',
      );
      return tx.noticia.findUniqueOrThrow({
        where: { id_noticia },
        include: DETALLE,
      });
    });
  }

  private async recursoYoutube(
    tx: Prisma.TransactionClient,
    id_editor: string,
    video: Awaited<ReturnType<YoutubeService['verificar']>>,
  ) {
    await tx.recursoMultimedia.createMany({
      data: [
        {
          id_usuario_registrador: id_editor,
          tipo: 'video',
          proveedor: 'youtube',
          espacio_proveedor: 'global',
          identificador_externo: video.id,
          ubicacion: video.url,
          credito_origen: video.autor,
        },
      ],
      skipDuplicates: true,
    });
    return tx.recursoMultimedia.findUniqueOrThrow({
      where: {
        proveedor_espacio_proveedor_identificador_externo: {
          proveedor: 'youtube',
          espacio_proveedor: 'global',
          identificador_externo: video.id,
        },
      },
    });
  }

  async validarContenido(id_editor: string, id_noticia: string) {
    const noticia = await this.consultar(id_editor, id_noticia);
    return this.validarVersion(noticia, this.prisma, true);
  }

  async validarVersion(
    noticia: NoticiaConVersion,
    lector: PrismaService | Prisma.TransactionClient,
    comprobarVideos: boolean,
  ) {
    const version = noticia.versiones[0];
    if (!version) throw new NotFoundException('La noticia no tiene versiones.');
    const errores: { campo: string; codigo: string; mensaje: string }[] = [];
    const agregar = (campo: string, codigo: string, mensaje: string) =>
      errores.push({ campo, codigo, mensaje });
    const usos = version.usos_multimedia;
    const imagenes = usos.filter((u) => u.recurso.tipo === 'imagen');
    const videos = usos.filter((u) => u.recurso.tipo === 'video');
    const cuerpo = analizarCuerpo(version.cuerpo_html);
    if (!version.titulo.trim() || Array.from(version.titulo).length > 140)
      agregar(
        'titulo',
        'TITULO_INVALIDO',
        'Completa un título de hasta 140 caracteres.',
      );
    if (
      !['nota', 'video', 'galeria', 'columna'].includes(version.formato ?? '')
    )
      agregar(
        'formato',
        'FORMATO_REQUERIDO',
        'Selecciona uno de los cuatro formatos editoriales.',
      );
    if (!version.resumen_breve?.trim())
      agregar(
        'resumen_breve',
        'RESUMEN_REQUERIDO',
        'Completa el resumen breve.',
      );
    else if (contarPalabras(version.resumen_breve) > 300)
      agregar(
        'resumen_breve',
        'RESUMEN_DEMASIADO_LARGO',
        'El resumen breve admite hasta 300 palabras.',
      );
    const categoria =
      version.id_categoria && version.id_seccion
        ? await lector.categoria.findFirst({
            where: {
              id_categoria: version.id_categoria,
              id_seccion: version.id_seccion,
              activo: true,
              seccion: { activo: true },
            },
          })
        : null;
    if (!categoria)
      agregar(
        'clasificacion',
        'CLASIFICACION_REQUERIDA',
        'Selecciona una sección y categoría activas y compatibles.',
      );
    if (
      version.autores.length < 1 ||
      version.autores.length > 3 ||
      version.autores.some((a) => !a.nombre_publico_autor.trim())
    )
      agregar(
        'autores',
        'AUTORIA_REQUERIDA',
        'Se requiere entre una y tres firmas identificadas.',
      );
    if (
      ['nota', 'columna'].includes(version.formato ?? '') &&
      !cuerpo.tieneTexto
    )
      agregar(
        'cuerpo_html',
        'CUERPO_REQUERIDO',
        'Nota y columna requieren un cuerpo con texto.',
      );
    const galeria = imagenes.filter((u) => u.funcion === 'galeria');
    if (version.formato === 'galeria') {
      if (
        galeria.length < 2 ||
        galeria.length > 10 ||
        new Set(galeria.map((u) => u.id_recurso_multimedia)).size !==
          galeria.length
      )
        agregar(
          'galeria',
          'GALERIA_INCOMPLETA',
          'La galería requiere de dos a diez imágenes distintas.',
        );
      if (
        galeria.some((u) => !u.orden || u.orden < 1) ||
        new Set(galeria.map((u) => u.orden)).size !== galeria.length
      )
        agregar(
          'galeria',
          'ORDEN_INVALIDO',
          'Las posiciones de galería deben ser positivas y distintas.',
        );
    }
    const portadas = imagenes.filter((u) => u.funcion === 'portada');
    if (
      (imagenes.length ||
        videos.length ||
        cuerpo.imagenes.length ||
        cuerpo.videos.length ||
        ['video', 'galeria'].includes(version.formato ?? '')) &&
      portadas.length !== 1
    )
      agregar(
        'portada',
        'PORTADA_REQUERIDA',
        'El contenido visual requiere una portada.',
      );
    if (
      portadas.some(
        (u) => !portadaCompatible(u.recurso.ancho_px, u.recurso.alto_px),
      )
    )
      agregar(
        'portada',
        'PORTADA_INSUFICIENTE',
        'La portada requiere al menos 1280 × 720 píxeles y proporción exacta 16:9.',
      );
    if (
      version.formato === 'galeria' &&
      portadas.some(
        (p) =>
          !galeria.some(
            (g) => g.id_recurso_multimedia === p.id_recurso_multimedia,
          ),
      )
    )
      agregar(
        'portada',
        'PORTADA_AJENA_GALERIA',
        'La portada debe pertenecer a la galería.',
      );
    for (const uso of imagenes) {
      const r = uso.recurso;
      if (
        !r.activo ||
        r.proveedor !== 'cloudinary' ||
        !['jpeg', 'png', 'webp'].includes(r.formato ?? '') ||
        !r.tamano_bytes ||
        r.tamano_bytes < 1 ||
        r.tamano_bytes > MAXIMO_IMAGEN_BYTES ||
        !r.ancho_px ||
        !r.alto_px
      )
        agregar(
          'imagenes',
          'IMAGEN_NO_DISPONIBLE',
          'Hay imágenes no disponibles o con metadatos inválidos.',
        );
      if (!uso.texto_alternativo?.trim() || !uso.credito?.trim())
        agregar(
          'imagenes',
          'METADATOS_REQUERIDOS',
          'Cada imagen necesita texto alternativo y crédito propios de la versión.',
        );
    }
    for (const img of cuerpo.imagenes) {
      const asociado = imagenes.find(
        (u) =>
          u.id_recurso_multimedia === img.id?.toLowerCase() &&
          [
            u.recurso.ubicacion,
            `/api/multimedia/imagenes/${u.id_recurso_multimedia}/contenido`,
            `/api/publico/imagenes/${u.id_recurso_multimedia}`,
          ].includes(img.src),
      );
      if (!asociado || !img.alt?.trim())
        agregar(
          'cuerpo_html',
          'IMAGEN_NO_ASOCIADA',
          'Cada imagen del cuerpo debe identificar un recurso asociado y tener texto alternativo.',
        );
    }
    const principales = videos.filter((u) => u.funcion === 'video_principal');
    if (version.formato === 'video' && principales.length !== 1)
      agregar(
        'video_principal',
        'VIDEO_REQUERIDO',
        'El formato video requiere una referencia principal de YouTube.',
      );
    const referencias = new Map<string, string>();
    for (const uso of videos) {
      try {
        const video = normalizarYoutube(uso.recurso.ubicacion ?? '');
        if (
          !uso.recurso.activo ||
          uso.recurso.proveedor !== 'youtube' ||
          video.id !== uso.recurso.identificador_externo
        )
          throw new Error('Referencia inválida');
        referencias.set(video.id, video.url);
      } catch {
        agregar(
          'video',
          'REFERENCIA_INVALIDA',
          'Hay una referencia de vídeo inválida o inactiva.',
        );
      }
    }
    for (const url of cuerpo.videos) {
      const v = normalizarYoutube(url);
      referencias.set(v.id, v.url);
    }
    const verificados: { id: string; verificado_en: string }[] = [];
    if (comprobarVideos)
      await Promise.all(
        [...referencias.values()].map(async (url) => {
          try {
            const v = await this.youtube.verificar(url);
            verificados.push({ id: v.id, verificado_en: v.verificado_en });
          } catch (error) {
            agregar(
              'video',
              error instanceof BadRequestException
                ? 'VIDEO_NO_DISPONIBLE'
                : 'VIDEO_NO_VERIFICABLE',
              error instanceof BadRequestException
                ? 'Un vídeo ya no está disponible para su inserción.'
                : 'No se pudo comprobar YouTube; vuelve a intentarlo.',
            );
          }
        }),
      );
    return {
      id_noticia: noticia.id_noticia,
      id_version_noticia: version.id_version_noticia,
      formato: version.formato,
      contenido_valido: errores.length === 0,
      errores,
      videos_verificados: verificados.sort((a, b) => a.id.localeCompare(b.id)),
      alcance:
        'contenido; no envía a revisión ni valida la modalidad de publicación',
    };
  }

  async enviarRevision(
    id_editor: string,
    id_noticia: string,
    id_version: string,
  ) {
    const responsable = await this.prisma.usuario.findFirst({
      where: {
        id_usuario: id_editor,
        supervisor_asignado: { activo: true, rol: { codigo: 'supervisor' } },
      },
    });
    if (!responsable)
      throw new ConflictException(
        'El Superadministrador debe asignarte un Supervisor activo antes de enviar a revisión.',
      );
    // La comprobación de proveedores no mantiene una transacción ni bloqueos abiertos.
    const previa = await this.consultar(id_editor, id_noticia);
    const version = previa.versiones[0];
    if (
      !version ||
      version.id_version_noticia !== id_version ||
      !ESTADOS_EDITABLES.includes(version.estado_trabajo) ||
      previa.id_version_publica === id_version
    )
      throw new ConflictException(
        'Solo se puede enviar la versión de trabajo actual en Borrador o Devuelta.',
      );
    const validacion = await this.validarVersion(previa, this.prisma, true);
    const errores = [
      ...validacion.errores,
      ...erroresPropuesta(version, new Date()),
    ];
    if (errores.length)
      throw new BadRequestException({
        message:
          'Completa el contenido y la propuesta antes de enviar a revisión.',
        errores,
      });
    return this.escribir(id_editor, async (tx) => {
      if (
        !(await tx.usuario.findFirst({
          where: {
            id_usuario: id_editor,
            supervisor_asignado: {
              activo: true,
              rol: { codigo: 'supervisor' },
            },
          },
        }))
      )
        throw new ConflictException(
          'Tu Editor necesita un Supervisor activo para enviar a revisión.',
        );

      const actual = await this.versionEditable(
        tx,
        id_editor,
        id_noticia,
        id_version,
      );
      if (JSON.stringify(actual.noticia) !== JSON.stringify(previa))
        throw new ConflictException(
          'La noticia cambió durante la comprobación. Consúltala y vuelve a enviar.',
        );
      const ahora = new Date();
      const dentro = await this.validarVersion(actual.noticia, tx, false);
      const faltantes = [
        ...dentro.errores,
        ...erroresPropuesta(actual.version, ahora),
      ];
      if (faltantes.length)
        throw new BadRequestException({
          message:
            'Completa el contenido y la propuesta antes de enviar a revisión.',
          errores: faltantes,
        });
      const anterior = actual.version.estado_trabajo;
      await tx.versionNoticia.update({
        where: { id_version_noticia: id_version },
        data: {
          estado_trabajo: 'pendiente_aprobacion',
          enviada_en: ahora,
          actualizada_en: ahora,
        },
      });
      await tx.noticia.update({
        where: { id_noticia },
        data: { actualizada_en: ahora },
      });
      await tx.eventoHistorial.create({
        data: {
          id_usuario_actor: id_editor,
          id_noticia,
          id_version_noticia: id_version,
          origen: 'usuario',
          accion:
            anterior === 'devuelta' ? 'borrador_reenviado' : 'borrador_enviado',
          ocurrido_en: ahora,
          detalle: {
            estado_anterior: anterior,
            estado_nuevo: 'pendiente_aprobacion',
            estado_publicacion: actual.noticia.estado_publicacion,
            version_enviada: JSON.parse(
              JSON.stringify({
                ...actual.version,
                estado_trabajo: 'pendiente_aprobacion',
                enviada_en: ahora,
                actualizada_en: ahora,
              }),
            ) as Prisma.InputJsonValue,
            videos_verificados: validacion.videos_verificados,
          },
        },
      });
      return tx.noticia.findUniqueOrThrow({
        where: { id_noticia },
        include: DETALLE,
      });
    });
  }

  consultarHistorial(
    id_editor: string,
    id_noticia: string,
    pagina: number,
    limite: number,
    papelera = false,
    administracion = false,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const propia = await tx.noticia.findFirst({
          where: {
            id_noticia,
            id_usuario_editor: id_editor,
            enviada_papelera_en: papelera ? { not: null } : null,
          },
          select: { id_noticia: true },
        });
        if (!propia)
          throw new NotFoundException(
            'La noticia no existe o no está disponible.',
          );
        const total = await tx.eventoHistorial.count({ where: { id_noticia } });
        const elementos = await tx.eventoHistorial.findMany({
          where: { id_noticia },
          orderBy: [{ ocurrido_en: 'asc' }, { id_evento_historial: 'asc' }],
          skip: (pagina - 1) * limite,
          take: limite,
          select: {
            id_evento_historial: true,
            id_noticia: true,
            id_version_noticia: true,
            id_usuario_actor: true,
            origen: true,
            accion: true,
            ocurrido_en: true,
            motivo: true,
            detalle: true,
            actor: { select: { nombre_usuario: true } },
          },
        });
        return {
          pagina,
          limite,
          total,
          total_paginas: Math.ceil(total / limite),
          elementos,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async consultarImagenes(
    id_editor: string,
    id_noticia: string,
    id_version: string,
  ) {
    const version = await this.prisma.versionNoticia.findFirst({
      where: {
        id_version_noticia: id_version,
        id_noticia,
        noticia: { id_usuario_editor: id_editor, enviada_papelera_en: null },
      },
      select: {
        id_version_noticia: true,
        usos_multimedia: {
          where: { recurso: { tipo: 'imagen' } },
          include: { recurso: true },
          orderBy: [
            { funcion: 'asc' },
            { orden: 'asc' },
            { id_uso_recurso_version: 'asc' },
          ],
        },
      },
    });
    if (!version)
      throw new NotFoundException('La versión no existe o no está disponible.');
    return {
      id_version_noticia: version.id_version_noticia,
      imagenes: version.usos_multimedia,
    };
  }

  guardarImagenes(
    id_editor: string,
    id_noticia: string,
    id_version: string,
    datos: GuardarImagenesVersionDto,
  ) {
    return this.escribir(id_editor, async (tx) => {
      const { version } = await this.versionEditable(
        tx,
        id_editor,
        id_noticia,
        id_version,
      );
      const imagenes = datos.imagenes;
      if (imagenes.filter((i) => i.funcion === 'portada').length > 1) {
        throw new BadRequestException('Una versión admite una sola portada.');
      }
      const claves = imagenes.map(
        (i) => `${i.id_recurso_multimedia}:${i.funcion}`,
      );
      if (new Set(claves).size !== claves.length) {
        throw new BadRequestException(
          'Una imagen no puede repetirse con la misma función.',
        );
      }
      const galeria = imagenes.filter((i) => i.funcion === 'galeria');
      if (
        galeria.length > 10 ||
        new Set(galeria.map((i) => i.orden)).size !== galeria.length
      ) {
        throw new BadRequestException(
          'La galería admite hasta diez imágenes con posiciones distintas.',
        );
      }
      const portada = imagenes.find((i) => i.funcion === 'portada');
      if (
        version.formato === 'galeria' &&
        portada &&
        !galeria.some(
          (i) => i.id_recurso_multimedia === portada.id_recurso_multimedia,
        )
      ) {
        throw new BadRequestException(
          'La portada de una galería debe ser una de sus imágenes.',
        );
      }
      const ids = [...new Set(imagenes.map((i) => i.id_recurso_multimedia))];
      // Las nuevas selecciones pertenecen al Editor. Conservar también los usos
      // ya vinculados a esta versión antes de separar las bibliotecas.
      if (ids.length)
        await tx.$queryRaw`SELECT id_recurso_multimedia FROM recurso_multimedia WHERE id_recurso_multimedia IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id_recurso_multimedia FOR SHARE`;
      const recursos = await tx.recursoMultimedia.findMany({
        where: {
          id_recurso_multimedia: { in: ids },
          OR: [
            { id_usuario_registrador: id_editor },
            { usos: { some: { id_version_noticia: id_version } } },
          ],
          tipo: 'imagen',
          proveedor: 'cloudinary',
          activo: true,
        },
      });
      if (
        recursos.length !== ids.length ||
        recursos.some(
          (r) =>
            !['jpeg', 'png', 'webp'].includes(r.formato ?? '') ||
            !r.tamano_bytes ||
            r.tamano_bytes < 1 ||
            r.tamano_bytes > MAXIMO_IMAGEN_BYTES ||
            !r.ancho_px ||
            r.ancho_px < 1 ||
            !r.alto_px ||
            r.alto_px < 1,
        )
      ) {
        throw new BadRequestException(
          'Selecciona imágenes activas y válidas de tu biblioteca o conserva las ya asociadas a esta versión.',
        );
      }
      if (portada) {
        const recurso = recursos.find(
          (r) => r.id_recurso_multimedia === portada.id_recurso_multimedia,
        )!;
        if (!portadaCompatible(recurso.ancho_px, recurso.alto_px)) {
          throw new BadRequestException(
            'La portada requiere al menos 1280 × 720 píxeles y proporción exacta 16:9.',
          );
        }
      }
      const where = {
        id_version_noticia: id_version,
        recurso: { tipo: 'imagen' },
      };
      const anteriores = await tx.usoRecursoVersion.findMany({
        where,
        select: {
          id_recurso_multimedia: true,
          funcion: true,
          orden: true,
          texto_alternativo: true,
          credito: true,
          pie: true,
        },
      });
      await tx.usoRecursoVersion.deleteMany({ where });
      const siguientes = imagenes.map((i) => ({
        id_recurso_multimedia: i.id_recurso_multimedia,
        funcion: i.funcion,
        orden: i.orden ?? null,
        texto_alternativo: i.texto_alternativo,
        credito: i.credito,
        pie: i.pie ?? null,
      }));
      await tx.usoRecursoVersion.createMany({
        data: siguientes.map((i) => ({ ...i, id_version_noticia: id_version })),
      });
      await tx.versionNoticia.update({
        where: { id_version_noticia: id_version },
        data: { actualizada_en: new Date() },
      });
      await tx.noticia.update({
        where: { id_noticia },
        data: { actualizada_en: new Date() },
      });
      await tx.eventoHistorial.create({
        data: {
          id_usuario_actor: id_editor,
          id_noticia,
          id_version_noticia: id_version,
          origen: 'usuario',
          accion: 'imagenes_version_guardadas',
          detalle: { imagenes_antes: anteriores, imagenes_despues: siguientes },
        },
      });
      const usos = await tx.usoRecursoVersion.findMany({
        where,
        include: { recurso: true },
        orderBy: [
          { funcion: 'asc' },
          { orden: 'asc' },
          { id_uso_recurso_version: 'asc' },
        ],
      });
      return { id_version_noticia: id_version, imagenes: usos };
    });
  }

  private async versionEditable(
    tx: Prisma.TransactionClient,
    id_editor: string,
    id_noticia: string,
    id_version?: string,
  ) {
    // Los futuros cambios de revisión/publicación deben compartir este bloqueo de noticia.
    const disponibles = await tx.$queryRaw<{ id_noticia: string }[]>`
      SELECT id_noticia FROM noticia
      WHERE id_noticia = ${id_noticia}::uuid AND id_usuario_editor = ${id_editor}::uuid
        AND enviada_papelera_en IS NULL FOR UPDATE
    `;
    if (!disponibles.length)
      throw new NotFoundException('La noticia no existe o no está disponible.');
    const noticia = await tx.noticia.findUniqueOrThrow({
      where: { id_noticia },
      include: DETALLE,
    });
    const version = noticia.versiones[0];
    if (id_version && id_version !== version?.id_version_noticia) {
      const existe = await tx.versionNoticia.findFirst({
        where: { id_version_noticia: id_version, id_noticia },
        select: { id_version_noticia: true },
      });
      if (!existe)
        throw new NotFoundException('La versión no pertenece a esta noticia.');
      throw new ConflictException(
        'Solo se puede editar la versión más reciente.',
      );
    }
    if (
      !version ||
      !ESTADOS_EDITABLES.includes(version.estado_trabajo) ||
      version.id_version_noticia === noticia.id_version_publica
    ) {
      throw new ConflictException('La versión actual no admite edición.');
    }
    return { noticia, version };
  }

  private registrarEvento(
    tx: Prisma.TransactionClient,
    id_usuario_actor: string,
    id_noticia: string,
    id_version_noticia: string,
    accion: string,
  ) {
    return tx.eventoHistorial.create({
      data: {
        id_usuario_actor,
        id_noticia,
        id_version_noticia,
        origen: 'usuario',
        accion,
      },
    });
  }

  private async escribir<T>(
    id_editor: string,
    operacion: (tx: Prisma.TransactionClient) => Promise<T>,
    administracion = false,
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Serializa guardados del mismo Editor, incluido el conteo del límite de borradores.
      const usuarios = await tx.$queryRaw<
        { id_usuario: string }[]
      >`SELECT id_usuario FROM usuario WHERE id_usuario = ${id_editor}::uuid FOR UPDATE`;
      if (
        !usuarios.length ||
        !(await tx.usuario.findFirst({
          where: {
            id_usuario: id_editor,
            activo: true,
            rol: { codigo: administracion ? 'superadmin' : 'editor' },
          },
        }))
      )
        throw new ForbiddenException(
          'La cuenta no está habilitada para editar.',
        );
      return operacion(tx);
    });
  }
}
