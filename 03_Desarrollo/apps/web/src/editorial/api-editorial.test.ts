import { afterEach, describe, expect, it, vi } from "vitest";
import { apiEditorial, MAXIMO_BORRADOR_BYTES } from "./api-editorial";
afterEach(() => vi.unstubAllGlobals());
describe("Errores de tamaño editorial", () => {
  it("traduce un 413 de JSON o HTML sin perder el mensaje de conservación", async () => {
    const peticion = vi
      .fn()
      .mockResolvedValue(
        new Response("<h1>request entity too large</h1>", { status: 413 }),
      );
    vi.stubGlobal("fetch", peticion);
    await expect(
      apiEditorial(
        "noticias/11111111-1111-4111-8111-111111111111/borrador",
        new AbortController().signal,
        "PATCH",
        { cuerpo_html: "Contenido" },
      ),
    ).rejects.toThrow(/Tus cambios siguen en el formulario/);
  });
  it("cuenta bytes UTF-8 antes de enviar borradores mayores de 2 MB", async () => {
    const peticion = vi.fn();
    vi.stubGlobal("fetch", peticion);
    await expect(
      apiEditorial(
        "noticias/11111111-1111-4111-8111-111111111111/borrador",
        new AbortController().signal,
        "PATCH",
        { cuerpo_html: "á".repeat(MAXIMO_BORRADOR_BYTES / 2) },
      ),
    ).rejects.toThrow(/2 MB/);
    expect(peticion).not.toHaveBeenCalled();
  });
  it("distingue un rechazo de tamaño al subir una imagen", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("{}", { status: 413 })),
    );
    await expect(
      apiEditorial(
        "multimedia/imagenes",
        new AbortController().signal,
        "POST",
        new FormData(),
      ),
    ).rejects.toThrow(/La imagen supera/);
  });
});
