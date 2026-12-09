export type Formato = "nota" | "video" | "galeria" | "columna";
export const formatos: Record<Formato, string> = {
  nota: "Nota",
  video: "Vídeo",
  galeria: "Galería",
  columna: "Columna",
};
export type Recurso = {
  id_recurso_multimedia: string;
  tipo: string;
  proveedor: string;
  ubicacion: string | null;
  identificador_externo: string;
  credito_origen: string | null;
  ancho_px: number | null;
  alto_px: number | null;
  tamano_bytes: number | null;
};
export type Uso = {
  id_recurso_multimedia: string;
  funcion: string;
  orden: number | null;
  texto_alternativo: string | null;
  credito: string | null;
  pie: string | null;
  recurso: Recurso;
};
export type Firma = {
  id_firma_editorial: string;
  nombre_publico_firma: string;
  biografia: string | null;
};
export type Autor = {
  id_firma_editorial: string;
  posicion: number;
  nombre_publico_autor: string;
  biografia: string | null;
};
export type Version = {
  id_version_noticia: string;
  numero: number;
  titulo: string;
  antetitulo: string | null;
  resumen_breve: string | null;
  cuerpo_html: string | null;
  fuentes: string | null;
  formato: Formato | null;
  fecha_hecho: string | null;
  id_seccion: string | null;
  id_categoria: string | null;
  estado_trabajo: string;
  actualizada_en: string;
  modalidad_propuesta?: "inmediata" | "programada" | null;
  publicacion_propuesta_en?: string | null;
  retiro_propuesto_en?: string | null;
  destacado_propuesto?: boolean;
  mostrar_portada_en_tarjeta?: boolean;
  enviada_en?: string | null;
  revisiones?: {
    decision: string;
    observaciones: string | null;
    decidida_en: string;
    supervisor: { nombre_usuario: string };
  }[];
  autores: Autor[];
  etiquetas: { id_etiqueta: string; etiqueta: { nombre_etiqueta: string } }[];
  usos_multimedia: Uso[];
};
export type Noticia = {
  id_noticia: string;
  id_version_publica: string | null;
  estado_publicacion: string;
  slug?: string;
  publicada_en?: string | null;
  retiro_programado_en?: string | null;
  actualizada_en: string;
  versiones: Version[];
};
export type ContextoEditorial = {
  actividad: () => void;
  accesoRechazado: () => void;
};
export const esEditable = (n: Noticia) =>
  !!n.versiones[0] &&
  ["borrador", "devuelta"].includes(n.versiones[0].estado_trabajo) &&
  n.id_version_publica !== n.versiones[0].id_version_noticia;
