import { solicitarApi } from "../cliente-http";

export type EstadoTrabajo =
  "" | "borrador" | "devuelta" | "pendiente_aprobacion" | "cerrada";
export type ConsultaTemas = {
  buscar: string;
  estado: EstadoTrabajo;
  pagina: number;
  limite: number;
};
export type Tema = {
  editor?: {
    nombre_usuario: string;
    supervisor_asignado?: { nombre_usuario: string } | null;
  };
  id_noticia: string;
  estado_publicacion: string;
  actualizada_en: string;
  enviada_papelera_en?: string | null;
  puede_eliminar_definitivamente?: boolean;
  versiones: {
    id_version_noticia: string;
    numero: number;
    titulo: string;
    resumen_breve: string | null;
    formato: "nota" | "video" | "galeria" | "columna" | null;
    estado_trabajo: Exclude<EstadoTrabajo, "">;
  }[];
};
export type ResumenTemas = {
  total: number;
  borradores: number;
  en_revision: number;
  por_corregir: number;
  publicadas: number;
};
export type PaginaTemas = {
  resumen?: ResumenTemas;
  pagina: number;
  limite: number;
  total: number;
  total_paginas: number;
  elementos: Tema[];
};

export class ErrorTemas extends Error {
  constructor(public codigo: number) {
    super("No se pudieron consultar tus temas.");
  }
}

export async function consultarTemas(
  consulta: ConsultaTemas,
  signal: AbortSignal,
  papelera = false,
  administracion = false,
): Promise<PaginaTemas> {
  const parametros = new URLSearchParams({
    pagina: String(consulta.pagina),
    limite: String(consulta.limite),
  });
  if (consulta.buscar.trim()) parametros.set("buscar", consulta.buscar.trim());
  if (consulta.estado) parametros.set("estado_trabajo", consulta.estado);
  const respuesta = await solicitarApi(
    (administracion
      ? "/api/administracion/noticias" + (papelera ? "/papelera?" : "?")
      : "/api/noticias/" + (papelera ? "papelera?" : "mis-temas?")) +
      parametros,
    {
      privada: true,
      signal,
      timeoutMs: 12000,
    },
  );
  if (!respuesta.ok) throw new ErrorTemas(respuesta.status);
  return respuesta.json() as Promise<PaginaTemas>;
}
