type Opciones = {
  signal: AbortSignal;
  privada: boolean;
  timeoutMs?: number;
  method?: string;
  headers?: HeadersInit;
  body?: BodyInit;
};

// Las peticiones del navegador permanecen en el origen del portal.
// Los clientes de cada módulo interpretan los estados HTTP sin mezclar permisos.
export function solicitarApi(ruta: string, opciones: Opciones) {
  if (!ruta.startsWith("/api/") && ruta !== "/health")
    throw new Error("La ruta debe pertenecer a la API del portal.");
  return fetch(ruta, {
    method: opciones.method ?? "GET",
    credentials: opciones.privada ? "same-origin" : "omit",
    cache: "no-store",
    signal: AbortSignal.any([
      opciones.signal,
      AbortSignal.timeout(opciones.timeoutMs ?? 15000),
    ]),
    headers: opciones.headers,
    body: opciones.body,
  });
}
