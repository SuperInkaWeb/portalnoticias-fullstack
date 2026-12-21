import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../base-datos/prisma.service';
import { sanearCuerpo } from './contenido-html';
import { contarPalabras } from './palabras';

const LOTE = 'superinka-institucional-inicial-v1';
const CANTIDAD = 14;
const hash = (valor: string) =>
  createHash('sha256').update(valor).digest('hex');
const normalizar = (valor: string) =>
  valor.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const texto = (valor: unknown): valor is string =>
  typeof valor === 'string' && !!valor.trim();
const lista = (valor: unknown): valor is string[] =>
  Array.isArray(valor) && valor.every(texto);
const escapar = (valor: string) =>
  valor.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
function idFuente(sha: string) {
  const hex = hash('superinka-carga-v1:' + sha);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
type Articulo = {
  tipo: string;
  sha256: string;
  ruta: string;
  titulo: string;
  antetitulo?: string | null;
  resumen_breve: string;
  resumen_aprobado: boolean;
  parrafos: string[];
  autores: string[];
  fuentes: string[];
  seccion: string;
  categoria: string;
  estructura_pendiente?: unknown;
};
type Manifiesto = { version: number; articulos: Articulo[] };

@Injectable()
export class ImportacionInstitucionalService {
  constructor(private readonly prisma: PrismaService) {}

  private comprobar(manifiesto: unknown): Manifiesto {
    const m = manifiesto as Manifiesto;
    if (
      m?.version !== 1 ||
      !Array.isArray(m.articulos) ||
      m.articulos.length !== CANTIDAD
    )
      throw new BadRequestException(
        'El manifiesto debe contener exactamente 14 artículos.',
      );
    const ids = new Set<string>(),
      titulos = new Set<string>();
    for (const [i, a] of m.articulos.entries()) {
      const ambiguo = Array.isArray(a?.estructura_pendiente)
        ? a.estructura_pendiente.length > 0
        : Boolean(a?.estructura_pendiente);
      if (
        !a ||
        a.tipo !== 'articulo' ||
        ambiguo ||
        typeof a.sha256 !== 'string' ||
        !/^[a-f0-9]{64}$/.test(a.sha256) ||
        ids.has(a.sha256) ||
        !texto(a.titulo) ||
        Array.from(a.titulo).length > 140 ||
        titulos.has(normalizar(a.titulo)) ||
        !texto(a.ruta) ||
        (a.antetitulo != null && typeof a.antetitulo !== 'string') ||
        !lista(a.parrafos) ||
        !a.parrafos.length ||
        !lista(a.autores) ||
        a.autores.length < 1 ||
        a.autores.length > 3 ||
        new Set(a.autores).size !== a.autores.length ||
        !lista(a.fuentes) ||
        !texto(a.seccion) ||
        !texto(a.categoria) ||
        !texto(a.resumen_breve) ||
        contarPalabras(a.resumen_breve) > 300 ||
        a.resumen_aprobado !== true
      )
        throw new BadRequestException(
          `Artículo ${i + 1}: revisa estructura, clasificación, firma, fuente o resumen aprobado.`,
        );
      ids.add(a.sha256);
      titulos.add(normalizar(a.titulo));
    }
    return m;
  }

  async procesar(
    actor: string,
    entrada: unknown,
    autorizacion?: { digest: string; confirmacion: string },
  ) {
    const manifiesto = this.comprobar(entrada);
    const digest = hash(JSON.stringify(entrada));
    if (
      autorizacion &&
      (autorizacion.digest !== digest ||
        autorizacion.confirmacion !== 'PUBLICAR 14 NOTICIAS')
    )
      throw new BadRequestException(
        'Valida nuevamente el manifiesto y confirma PUBLICAR 14 NOTICIAS.',
      );
    return this.prisma.$transaction(
      async (tx) => {
        if (autorizacion) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(1110, 606)`;
          await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario = ${actor}::uuid FOR UPDATE`;
        } else await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const responsable = await tx.usuario.findFirst({
          where: {
            id_usuario: actor,
            activo: true,
            rol: { codigo: 'superadmin' },
          },
          select: { id_usuario: true, nombre_usuario: true },
        });
        if (!responsable)
          throw new ForbiddenException(
            'Solo un Superadministrador activo puede efectuar la carga.',
          );
        if (autorizacion)
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(1110, 1)`;
        const previo = await tx.eventoHistorial.findFirst({
          where: { accion: 'carga_institucional_lote', id_elemento: LOTE },
          include: { actor: { select: { nombre_usuario: true } } },
        });
        if (previo) {
          const detalle = previo.detalle as {
            manifiesto_sha256?: string;
          } | null;
          if (detalle?.manifiesto_sha256 !== digest)
            throw new ConflictException(
              'La importación inicial ya se realizó con otro manifiesto.',
            );
          return {
            digest,
            preparadas: CANTIDAD,
            insertadas: 0,
            existentes: CANTIDAD,
            responsable:
              previo.actor?.nombre_usuario ??
              'Importación institucional registrada',
          };
        }
        const categorias = await tx.categoria.findMany({
          where: { activo: true, seccion: { activo: true } },
          include: { seccion: true },
        });
        const preparados: {
          a: Articulo;
          id: string;
          slug: string;
          categoria: (typeof categorias)[number];
          cuerpo: string;
        }[] = [];
        for (const [i, a] of manifiesto.articulos.entries()) {
          const coincidencias = categorias.filter(
            (c) =>
              normalizar(c.nombre_categoria) === normalizar(a.categoria) &&
              normalizar(c.seccion.nombre_seccion) === normalizar(a.seccion),
          );
          if (coincidencias.length !== 1)
            throw new BadRequestException(
              `Artículo ${i + 1}: clasificación no disponible o ambigua.`,
            );
          const id = idFuente(a.sha256);
          const slug =
            normalizar(a.titulo)
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '') +
            '-' +
            a.sha256.slice(0, 12);
          if (
            (await tx.noticia.findFirst({
              where: {
                OR: [
                  { id_noticia: id },
                  { slug },
                  {
                    versiones: {
                      some: {
                        titulo: { equals: a.titulo, mode: 'insensitive' },
                      },
                    },
                  },
                ],
              },
            })) ||
            (await tx.redireccionNoticia.findUnique({
              where: { slug_anterior: slug },
            }))
          )
            throw new ConflictException(
              `Artículo ${i + 1}: posible duplicado o slug ocupado.`,
            );
          preparados.push({
            a,
            id,
            slug,
            categoria: coincidencias[0],
            cuerpo: sanearCuerpo(
              a.parrafos.map((p) => '<p>' + escapar(p) + '</p>').join(''),
            ),
          });
        }
        if (!autorizacion)
          return {
            digest,
            preparadas: CANTIDAD,
            insertadas: 0,
            existentes: 0,
            responsable: responsable.nombre_usuario,
            articulos: preparados.map(({ a }) => ({
              titulo: a.titulo,
              seccion: a.seccion,
              categoria: a.categoria,
            })),
          };
        const ahora = new Date();
        for (const { a, id, slug, categoria, cuerpo } of preparados) {
          const noticia = await tx.noticia.create({
            data: {
              id_noticia: id,
              // La FK identifica al propietario interno; la autorización excepcional
              // no cambia el rol del Superadministrador ni las firmas de la noticia.
              id_usuario_editor: responsable.id_usuario,
              slug,
              versiones: {
                create: {
                  numero: 1,
                  titulo: a.titulo,
                  antetitulo: a.antetitulo || null,
                  resumen_breve: a.resumen_breve,
                  formato: 'nota',
                  cuerpo_html: cuerpo,
                  fuentes: a.fuentes.join('\n') || null,
                  id_seccion: categoria.id_seccion,
                  id_categoria: categoria.id_categoria,
                  estado_trabajo: 'cerrada',
                  modalidad_propuesta: 'inmediata',
                  mostrar_portada_en_tarjeta: false,
                },
              },
            },
            include: { versiones: true },
          });
          const version = noticia.versiones[0].id_version_noticia;
          for (const [i, nombre] of a.autores.entries()) {
            let firma = await tx.firmaEditorial.findFirst({
              where: { nombre_publico_firma: nombre, activo: true },
              orderBy: { id_firma_editorial: 'asc' },
            });
            if (!firma)
              firma = await tx.firmaEditorial.create({
                data: { nombre_publico_firma: nombre },
              });
            await tx.versionAutor.create({
              data: {
                id_version_noticia: version,
                id_firma_editorial: firma.id_firma_editorial,
                posicion: i + 1,
                nombre_publico_autor: nombre,
              },
            });
          }
          await tx.eventoHistorial.create({
            data: {
              id_usuario_actor: actor,
              id_noticia: id,
              id_version_noticia: version,
              origen: 'usuario',
              accion: 'publicacion_institucional_inicial',
              ocurrido_en: ahora,
              id_elemento: LOTE,
              motivo:
                'Publicación institucional inicial autorizada por Superadministrador',
              detalle: {
                origen_sha256: a.sha256,
                archivo_origen: a.ruta.split(/[\\/]/).pop()!,
                manifiesto_sha256: digest,
                responsable_importacion: responsable.id_usuario,
                estado_nuevo: 'cerrada',
                estado_publicacion_nuevo: 'publicada',
              },
            },
          });
          await tx.noticia.update({
            where: { id_noticia: id },
            data: {
              estado_publicacion: 'publicada',
              id_version_publica: version,
              publicada_en: ahora,
            },
          });
        }
        await tx.eventoHistorial.create({
          data: {
            id_usuario_actor: actor,
            origen: 'usuario',
            accion: 'carga_institucional_lote',
            id_elemento: LOTE,
            detalle: {
              manifiesto_sha256: digest,
              responsable_importacion: responsable.id_usuario,
              cantidad: CANTIDAD,
            },
          },
        });
        return {
          digest,
          preparadas: CANTIDAD,
          insertadas: CANTIDAD,
          existentes: 0,
          responsable: responsable.nombre_usuario,
        };
      },
      { isolationLevel: 'Serializable', timeout: 60000 },
    );
  }
}
