import { noticiaVisible } from '../multimedia/entrega-imagen.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../base-datos/prisma.service';
import { Prisma } from '../generado/prisma/client';
import { sanearCuerpo } from '../noticias/contenido-html';
import { normalizarYoutube } from '../noticias/youtube';
import type { ListarPublicacionesDto } from './dto/listar-publicaciones.dto';
import { candidatasBusqueda, rangoPublico } from './busqueda-publica';

// Las selecciones públicas son independientes del detalle interno de trabajo.
const RECURSO = {
  id_recurso_multimedia: true,
  tipo: true,
  ubicacion: true,
  ancho_px: true,
  alto_px: true,
} satisfies Prisma.RecursoMultimediaSelect;
const USO = {
  funcion: true,
  orden: true,
  texto_alternativo: true,
  credito: true,
  pie: true,
  recurso: { select: RECURSO },
} satisfies Prisma.UsoRecursoVersionSelect;
const TARJETA_VERSION = {
  titulo: true,
  antetitulo: true,
  resumen_breve: true,
  formato: true,
  mostrar_portada_en_tarjeta: true,
  seccion: { select: { id_seccion: true, nombre_seccion: true } },
  categoria: { select: { id_categoria: true, nombre_categoria: true } },
  autores: {
    orderBy: { posicion: 'asc' },
    select: { nombre_publico_autor: true, posicion: true },
  },
  usos_multimedia: {
    where: { funcion: 'portada', recurso: { tipo: 'imagen' } },
    select: USO,
  },
} satisfies Prisma.VersionNoticiaSelect;
const TARJETA = {
  id_noticia: true,
  slug: true,
  publicada_en: true,
  version_publica: { select: TARJETA_VERSION },
} satisfies Prisma.NoticiaSelect;
const DETALLE_PUBLICO = {
  ...TARJETA,
  version_publica: {
    select: {
      ...TARJETA_VERSION,
      cuerpo_html: true,
      fuentes: true,
      fecha_hecho: true,
      autores: {
        orderBy: { posicion: 'asc' },
        select: {
          nombre_publico_autor: true,
          posicion: true,
          biografia: true,
          foto: { select: RECURSO },
        },
      },
      etiquetas: {
        orderBy: { id_etiqueta: 'asc' },
        select: {
          etiqueta: { select: { id_etiqueta: true, nombre_etiqueta: true } },
        },
      },
      usos_multimedia: {
        orderBy: [
          { funcion: 'asc' },
          { orden: 'asc' },
          { id_uso_recurso_version: 'asc' },
        ],
        select: USO,
      },
    },
  },
} satisfies Prisma.NoticiaSelect;
type Tarjeta = Prisma.NoticiaGetPayload<{ select: typeof TARJETA }>;
type Uso = Prisma.UsoRecursoVersionGetPayload<{ select: typeof USO }>;
type Recurso = Prisma.RecursoMultimediaGetPayload<{ select: typeof RECURSO }>;

function fotoPublica(recurso: Recurso | null) {
  if (
    !recurso ||
    recurso.tipo !== 'imagen' ||
    !recurso.ubicacion ||
    !URL.canParse(recurso.ubicacion)
  )
    return null;
  const origen = new URL(recurso.ubicacion);
  if (
    origen.origin !== 'https://res.cloudinary.com' ||
    origen.username ||
    origen.password
  )
    return null;
  return {
    url: `/api/publico/imagenes/${recurso.id_recurso_multimedia}`,
    ancho_px: recurso.ancho_px,
    alto_px: recurso.alto_px,
  };
}
function imagenPublica(uso: Uso | undefined) {
  const foto = fotoPublica(uso?.recurso ?? null);
  return foto && uso
    ? {
        ...foto,
        funcion: uso.funcion,
        orden: uso.orden,
        texto_alternativo: uso.texto_alternativo,
        credito: uso.credito,
        pie: uso.pie,
      }
    : null;
}
function tarjeta(noticia: Tarjeta) {
  const v = noticia.version_publica!;
  return {
    id_noticia: noticia.id_noticia,
    slug: noticia.slug,
    publicada_en: noticia.publicada_en,
    titulo: v.titulo,
    antetitulo: v.antetitulo,
    resumen_breve: v.resumen_breve,
    formato: v.formato,
    seccion: v.seccion,
    categoria: v.categoria,
    autores: v.autores.map((a) => ({
      nombre_publico_autor: a.nombre_publico_autor,
      posicion: a.posicion,
    })),
    mostrar_portada_en_tarjeta: v.mostrar_portada_en_tarjeta,
    portada: v.mostrar_portada_en_tarjeta
      ? imagenPublica(v.usos_multimedia.find((u) => u.funcion === 'portada'))
      : null,
  };
}

@Injectable()
export class PublicoService {
  constructor(private readonly prisma: PrismaService) {}

  portada() {
    const ahora = new Date();
    return this.prisma.$transaction(
      async (tx) => {
        const destacados = await tx.noticiaDestacada.findMany({
          where: { activo: true, noticia: this.visibles(ahora) },
          orderBy: [{ posicion: 'asc' }, { confirmada_en: 'desc' }],
          take: 5,
          select: { posicion: true, noticia: { select: TARJETA } },
        });
        const secciones = await tx.seccion.findMany({
          where: { activo: true },
          orderBy: [{ orden: 'asc' }, { id_seccion: 'asc' }],
          select: { id_seccion: true, nombre_seccion: true },
        });
        const bloques: {
          id_seccion: string;
          nombre_seccion: string;
          noticias: ReturnType<typeof tarjeta>[];
        }[] = [];
        for (const s of secciones) {
          const noticias = await tx.noticia.findMany({
            where: {
              AND: [
                this.visibles(ahora),
                { version_publica: { is: { id_seccion: s.id_seccion } } },
              ],
            },
            select: TARJETA,
            orderBy: [{ publicada_en: 'desc' }, { id_noticia: 'asc' }],
            take: 4,
          });
          if (noticias.length)
            bloques.push({ ...s, noticias: noticias.map(tarjeta) });
        }
        return {
          destacados: destacados.map((d) => ({
            ...tarjeta(d.noticia),
            posicion: d.posicion,
          })),
          secciones: bloques,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private visibles(ahora: Date): Prisma.NoticiaWhereInput {
    return noticiaVisible(ahora);
  }

  listar(consulta: ListarPublicacionesDto) {
    const pagina = Number(consulta.pagina ?? 1),
      limite = Number(consulta.limite ?? 10);
    const ahora = new Date();
    const rango = rangoPublico(consulta, ahora);
    if (consulta.q) return this.buscar(consulta, ahora, rango);
    const where: Prisma.NoticiaWhereInput = {
      AND: [
        this.visibles(ahora),
        { publicada_en: { gte: rango.desde, lt: rango.hasta } },
        {
          version_publica: {
            is: {
              id_seccion: consulta.id_seccion,
              id_categoria: consulta.id_categoria,
              formato: consulta.formato,
            },
          },
        },
      ],
    };
    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.noticia.count({ where });
        const noticias = await tx.noticia.findMany({
          where,
          select: TARJETA,
          orderBy: [{ publicada_en: 'desc' }, { id_noticia: 'asc' }],
          skip: (pagina - 1) * limite,
          take: limite,
        });
        return {
          pagina,
          limite,
          total,
          total_paginas: Math.ceil(total / limite),
          elementos: noticias.map(tarjeta),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private buscar(
    consulta: ListarPublicacionesDto,
    ahora: Date,
    rango: ReturnType<typeof rangoPublico>,
  ) {
    const pagina = Number(consulta.pagina ?? 1),
      limite = Number(consulta.limite ?? 10);
    const candidatas = candidatasBusqueda(consulta, ahora, rango);
    return this.prisma.$transaction(
      async (tx) => {
        const [conteo] = await tx.$queryRaw<
          { total: number }[]
        >(Prisma.sql`${candidatas}
        SELECT count(*)::int AS total FROM candidatas, consulta WHERE documento @@ texto`);
        const ids = await tx.$queryRaw<
          { id_noticia: string }[]
        >(Prisma.sql`${candidatas}
        SELECT id_noticia FROM candidatas, consulta WHERE documento @@ texto
        ORDER BY ts_rank(documento, texto) DESC, publicada_en DESC, id_noticia ASC
        LIMIT ${limite} OFFSET ${(pagina - 1) * limite}`);
        const noticias = ids.length
          ? await tx.noticia.findMany({
              where: {
                AND: [
                  this.visibles(ahora),
                  { id_noticia: { in: ids.map((n) => n.id_noticia) } },
                ],
              },
              select: TARJETA,
            })
          : [];
        const porId = new Map(noticias.map((n) => [n.id_noticia, n]));
        return {
          pagina,
          limite,
          total: conteo.total,
          total_paginas: Math.ceil(conteo.total / limite),
          elementos: ids.flatMap((n) => {
            const noticia = porId.get(n.id_noticia);
            return noticia ? [tarjeta(noticia)] : [];
          }),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async consultar(slug: string) {
    if (slug.length > 200 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
      throw new NotFoundException('La noticia no está disponible.');
    const noticia = await this.prisma.noticia.findFirst({
      where: { AND: [this.visibles(new Date()), { slug }] },
      select: DETALLE_PUBLICO,
    });
    if (!noticia?.version_publica)
      throw new NotFoundException('La noticia no está disponible.');
    const v = noticia.version_publica;
    let video: { url: string; url_insercion: string } | null = null;
    const principal = v.usos_multimedia.find(
      (u) => u.funcion === 'video_principal' && u.recurso.tipo === 'video',
    );
    if (principal?.recurso.ubicacion) {
      try {
        const referencia = normalizarYoutube(principal.recurso.ubicacion);
        video = { url: referencia.url, url_insercion: referencia.embed_url };
      } catch {
        /* Una referencia inválida nunca se convierte en un iframe arbitrario. */
      }
    }
    return {
      ...tarjeta(noticia),
      cuerpo_html:
        v.cuerpo_html === null
          ? null
          : sanearCuerpo(
              v.usos_multimedia.reduce(
                (html, u) =>
                  u.recurso.tipo === 'imagen' && u.recurso.ubicacion
                    ? html
                        .split(u.recurso.ubicacion)
                        .join(
                          `/api/publico/imagenes/${u.recurso.id_recurso_multimedia}`,
                        )
                        .split(
                          `/api/multimedia/imagenes/${u.recurso.id_recurso_multimedia}/contenido`,
                        )
                        .join(
                          `/api/publico/imagenes/${u.recurso.id_recurso_multimedia}`,
                        )
                    : html,
                v.cuerpo_html,
              ),
            ),
      fuentes: v.fuentes,
      fecha_hecho: v.fecha_hecho,
      autores: v.autores.map((a) => ({
        nombre_publico_autor: a.nombre_publico_autor,
        posicion: a.posicion,
        biografia: a.biografia,
        foto: fotoPublica(a.foto),
      })),
      etiquetas: v.etiquetas.map((e) => e.etiqueta),
      // Ocultar la portada en tarjetas no la elimina del detalle de la noticia.
      portada: imagenPublica(
        v.usos_multimedia.find((u) => u.funcion === 'portada'),
      ),
      imagenes: v.usos_multimedia
        .filter((u) => u.recurso.tipo === 'imagen')
        .map(imagenPublica)
        .filter((i) => i !== null),
      video_principal: video,
    };
  }
}
