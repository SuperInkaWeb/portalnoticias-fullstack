import { solicitarApi } from "../cliente-http";

export type ImagenPublica = {
  url: string;
  ancho_px: number | null;
  alto_px: number | null;
  funcion: string;
  orden: number | null;
  texto_alternativo: string | null;
  credito: string | null;
  pie: string | null;
};
export type NoticiaPublica = {
  id_noticia: string;
  slug: string;
  publicada_en: string;
  titulo: string;
  antetitulo: string | null;
  resumen_breve: string | null;
  formato: "nota" | "video" | "galeria" | "columna";
  seccion: { id_seccion: string; nombre_seccion: string } | null;
  categoria: { id_categoria: string; nombre_categoria: string } | null;
  autores: {
    nombre_publico_autor: string;
    posicion: number;
    biografia?: string | null;
    foto?: { url: string } | null;
  }[];
  mostrar_portada_en_tarjeta: boolean;
  portada: ImagenPublica | null;
};
export type DetallePublico = NoticiaPublica & {
  cuerpo_html: string | null;
  fuentes: string | null;
  fecha_hecho: string | null;
  etiquetas: { id_etiqueta: string; nombre_etiqueta: string }[];
  imagenes: ImagenPublica[];
  video_principal: { url: string; url_insercion: string } | null;
};
export type PaginaPublica = {
  pagina: number;
  limite: number;
  total: number;
  total_paginas: number;
  elementos: NoticiaPublica[];
};
export type PortadaPublica = {
  destacados: (NoticiaPublica & { posicion: number })[];
  secciones: {
    id_seccion: string;
    nombre_seccion: string;
    noticias: NoticiaPublica[];
  }[];
};
export class ErrorPublico extends Error {
  constructor(public estado: number) {
    super(
      estado === 404
        ? "La noticia no está disponible."
        : estado === 400
          ? "Revisa los filtros de la consulta."
          : "No se pudo cargar el contenido. Intenta de nuevo.",
    );
  }
}
export async function apiPublica<T>(
  ruta: string,
  signal: AbortSignal,
): Promise<T> {
  const r = await solicitarApi("/api/" + ruta, {
    privada: false,
    signal,
  });
  if (!r.ok) throw new ErrorPublico(r.status);
  return r.json() as Promise<T>;
}
export const mensajePublico = (e: unknown) =>
  e instanceof ErrorPublico
    ? e.message
    : "No se pudo conectar. Comprueba tu conexión e intenta de nuevo.";
