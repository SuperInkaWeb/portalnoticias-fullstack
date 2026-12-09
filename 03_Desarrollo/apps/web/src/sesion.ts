import { solicitarApi } from "./cliente-http";

export type Rol = "editor" | "supervisor" | "superadmin";
export type Cuenta = { autenticado: true; nombre: string; rol: Rol };
export type ResultadoSesion =
  | { tipo: "autenticada"; cuenta: Cuenta }
  | { tipo: "anonima" }
  | { tipo: "denegada" };

export async function consultarSesion(
  signal: AbortSignal,
): Promise<ResultadoSesion> {
  const respuesta = await solicitarApi("/api/auth/sesion", {
    privada: true,
    signal,
    timeoutMs: 10000,
  });
  if (respuesta.status === 401) return { tipo: "anonima" };
  if (respuesta.status === 403) return { tipo: "denegada" };
  if (!respuesta.ok) throw new Error("No se pudo consultar la sesión.");
  const cuenta = (await respuesta.json()) as Partial<Cuenta>;
  if (
    cuenta.autenticado !== true ||
    typeof cuenta.nombre !== "string" ||
    !["editor", "supervisor", "superadmin"].includes(cuenta.rol ?? "")
  ) {
    return { tipo: "denegada" };
  }
  return { tipo: "autenticada", cuenta: cuenta as Cuenta };
}
