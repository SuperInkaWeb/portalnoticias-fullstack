import { solicitarApi } from "../cliente-http";

export type ErrorCampoEditorial = {
  campo: string;
  codigo: string;
  mensaje: string;
};
export class ErrorEditorial extends Error {
  constructor(
    public codigo: number,
    mensaje: string,
    public errores: ErrorCampoEditorial[] = [],
  ) {
    super(mensaje);
  }
}
export const MAXIMO_BORRADOR_BYTES = 2_000_000;
const mensajeTamano =
  "El borrador supera el máximo de 2 MB por guardado. Reduce el contenido e intenta de nuevo. Tus cambios siguen en el formulario.";
export async function apiEditorial<T>(
  ruta: string,
  signal: AbortSignal,
  metodo = "GET",
  datos?: unknown,
): Promise<T> {
  const formulario = datos instanceof FormData;
  const cuerpoJson =
    datos === undefined || formulario ? undefined : JSON.stringify(datos);
  if (
    /^noticias\/(?:borradores|[a-f0-9-]{36}\/borrador)$/i.test(ruta) &&
    cuerpoJson &&
    new TextEncoder().encode(cuerpoJson).byteLength > MAXIMO_BORRADOR_BYTES
  ) {
    throw new ErrorEditorial(413, mensajeTamano);
  }
  const respuesta = await solicitarApi("/api/" + ruta, {
    method: metodo,
    privada: true,
    signal,
    timeoutMs: ruta.startsWith('administracion/importacion-institucional/') ? 75000 : formulario ? 60000 : 30000,
    headers:
      datos && !formulario ? { "Content-Type": "application/json" } : undefined,
    body: datos === undefined ? undefined : formulario ? datos : cuerpoJson,
  });
  const cuerpo = (await respuesta.json().catch(() => null)) as {
    message?: unknown;
    errores?: unknown;
  } | null;
  if (!respuesta.ok) {
    if (respuesta.status === 413) {
      throw new ErrorEditorial(
        413,
        ruta.startsWith('administracion/importacion-institucional/') ? 'El manifiesto supera el tamaño máximo permitido.' : formulario
          ? ruta === "multimedia/imagenes/preparar"
            ? "El original supera 10 MB. Selecciona un archivo más pequeño."
            : "La imagen supera el tamaño permitido. Utiliza un archivo de hasta 2 MB."
          : mensajeTamano,
      );
    }
    const detalle = cuerpo?.message;
    throw new ErrorEditorial(
      respuesta.status,
      typeof detalle === "string"
        ? detalle
        : Array.isArray(detalle)
          ? detalle.join(" ")
          : "No se pudo completar la operación. Intenta de nuevo.",
      Array.isArray(cuerpo?.errores)
        ? cuerpo.errores.filter(
            (e: unknown): e is ErrorCampoEditorial =>
              typeof e === "object" &&
              e !== null &&
              "campo" in e &&
              typeof e.campo === "string" &&
              "codigo" in e &&
              typeof e.codigo === "string" &&
              "mensaje" in e &&
              typeof e.mensaje === "string",
          )
        : [],
    );
  }
  return cuerpo as T;
}
export function mensajeError(error: unknown) {
  return error instanceof ErrorEditorial
    ? error.message
    : "No se pudo conectar con el portal. Comprueba tu conexión y vuelve a intentarlo.";
}
export function esErrorAcceso(error: unknown) {
  return error instanceof ErrorEditorial && [401, 403].includes(error.codigo);
}
