import { solicitarApi } from "../cliente-http";

export type Seccion = {
  id_seccion: string;
  nombre_seccion: string;
  orden: number;
  activo: boolean;
};
export type Categoria = {
  id_categoria: string;
  id_seccion: string;
  nombre_categoria: string;
  orden: number;
  activo: boolean;
};
export type Etiqueta = {
  id_etiqueta: string;
  nombre_etiqueta: string;
  nombre_normalizado_etiqueta: string;
  activo: boolean;
};
export type TipoCatalogo = "seccion" | "categoria" | "etiqueta";
export type RegistroCatalogo = Seccion | Categoria | Etiqueta;

export const configuracionCatalogo = {
  seccion: { ruta: "secciones", nombre: "nombre_seccion", singular: "sección" },
  categoria: {
    ruta: "categorias",
    nombre: "nombre_categoria",
    singular: "categoría",
  },
  etiqueta: {
    ruta: "etiquetas",
    nombre: "nombre_etiqueta",
    singular: "etiqueta",
  },
} as const;

export class ErrorCatalogo extends Error {
  constructor(
    public codigo: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export async function solicitarCatalogo<T>(
  ruta: string,
  signal: AbortSignal,
  metodo = "GET",
  datos?: Record<string, string | number | boolean>,
): Promise<T> {
  const respuesta = await solicitarApi("/api/catalogos/" + ruta, {
    method: metodo,
    privada: true,
    signal,
    timeoutMs: 12000,
    headers: datos ? { "Content-Type": "application/json" } : undefined,
    body: datos ? JSON.stringify(datos) : undefined,
  });
  const cuerpo: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    let mensaje = "No se pudo completar la operación. Vuelve a intentarlo.";
    if (typeof cuerpo === "object" && cuerpo !== null && "message" in cuerpo) {
      const detalle = cuerpo.message;
      if (typeof detalle === "string") mensaje = detalle;
      if (Array.isArray(detalle))
        mensaje = detalle.filter((v) => typeof v === "string").join(" ");
    }
    throw new ErrorCatalogo(respuesta.status, mensaje);
  }
  return cuerpo as T;
}
