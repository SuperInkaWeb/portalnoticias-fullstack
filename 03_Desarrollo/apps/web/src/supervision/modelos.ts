import type { Noticia, Version } from "../editorial/modelos";
export type Revision = {
  id_revision_editorial: string;
  decision: "devuelta" | "aprobada";
  observaciones: string | null;
  decidida_en: string;
  modalidad_autorizada: "inmediata" | "programada" | null;
  publicacion_autorizada_en: string | null;
  retiro_autorizado_en: string | null;
  supervisor?: { nombre_usuario: string };
  contenido_evaluado: Version;
};
export type NoticiaSupervision = Noticia & {
  programaciones?: {
    id_programacion_publicacion: string;
    id_version_noticia: string;
    estado: string;
    publicacion_autorizada_en: string;
    retiro_autorizado_en: string | null;
    ejecutada_en: string | null;
    cerrada_en: string | null;
  }[];
  revisiones?: Revision[];
  revision?: Revision;
  editor?: { nombre_usuario: string };
  publicada_en?: string | null;
};
export type PaginaRevision = {
  resumen?: Record<string, number>;
  pagina: number;
  limite: number;
  total: number;
  total_paginas: number;
  elementos: NoticiaSupervision[];
};
export const estadosPublicacion: Record<string, string> = {
  sin_publicar: "Sin publicar",
  programada: "Programada",
  publicada: "Publicada",
  despublicada: "Despublicada",
  expirada: "Expirada",
};
