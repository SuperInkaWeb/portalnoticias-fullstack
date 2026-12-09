import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { solicitarApi } from "./cliente-http";
import { apiPublica } from "./publico/api-publica";
import { consultarSesion } from "./sesion";
const peticion = vi.fn<typeof fetch>();
beforeEach(() => {
  peticion.mockReset();
  vi.stubGlobal("fetch", peticion);
});
afterEach(() => vi.unstubAllGlobals());
const signal = () => new AbortController().signal;
describe("Conexión de la web con la API", () => {
  it("permite consultar /health sin credenciales ni caché", async () => {
    peticion.mockResolvedValue(new Response(JSON.stringify({ status: "ok" })));
    const r = await solicitarApi("/health", {
      signal: signal(),
      privada: false,
    });
    expect(await r.json()).toEqual({ status: "ok" });
    expect(peticion).toHaveBeenCalledWith(
      "/health",
      expect.objectContaining({ credentials: "omit", cache: "no-store" }),
    );
  });
  it.each([
    "https://otro.invalid/api/noticias",
    "//otro.invalid/api/noticias",
    "/otra-ruta",
  ])("rechaza la ruta ajena %s antes de enviar", (ruta) => {
    expect(() =>
      solicitarApi(ruta, { signal: signal(), privada: true }),
    ).toThrow("API del portal");
    expect(peticion).not.toHaveBeenCalled();
  });
  it("envía la sesión solo al mismo origen y respeta la cancelación del formulario", async () => {
    const c = new AbortController();
    c.abort();
    peticion.mockRejectedValue(new DOMException("Cancelada", "AbortError"));
    await expect(
      solicitarApi("/api/noticias", { signal: c.signal, privada: true }),
    ).rejects.toMatchObject({ name: "AbortError" });
    const opciones = peticion.mock.calls[0][1]!;
    expect(opciones.credentials).toBe("same-origin");
    expect(opciones.signal?.aborted).toBe(true);
  });
  it("conserva método y datos sin añadir cabeceras de autorización al navegador", async () => {
    peticion.mockResolvedValue(new Response("{}"));
    await solicitarApi("/api/noticias/borradores", {
      signal: signal(),
      privada: true,
      method: "POST",
      body: '{"titulo":"Ejemplo"}',
      headers: { "Content-Type": "application/json" },
    });
    expect(peticion.mock.calls[0][1]).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"titulo":"Ejemplo"}',
    });
    expect(
      new Headers(peticion.mock.calls[0][1]?.headers).has("Authorization"),
    ).toBe(false);
  });
  it("un error público no envía a Auth0 ni consulta una sesión", async () => {
    peticion.mockResolvedValue(new Response("{}", { status: 503 }));
    await expect(
      apiPublica("publico/noticias", signal()),
    ).rejects.toMatchObject({ estado: 503 });
    expect(peticion).toHaveBeenCalledOnce();
    expect(peticion.mock.calls[0][1]?.credentials).toBe("omit");
  });
  it.each([
    [401, "anonima"],
    [403, "denegada"],
  ])("mantiene el significado de sesión HTTP %s", async (estado, tipo) => {
    peticion.mockResolvedValue(new Response("{}", { status: Number(estado) }));
    await expect(consultarSesion(signal())).resolves.toEqual({ tipo });
  });
});
