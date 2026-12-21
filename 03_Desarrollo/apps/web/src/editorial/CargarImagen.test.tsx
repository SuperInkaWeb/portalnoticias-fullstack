import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { CargarImagen } from "./CargarImagen";
import { respuestaEditorial as respuesta } from "./fixtures-editoriales";
const pedir = vi.fn<typeof fetch>();
const cerrar = vi.fn();
const guardada = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", pedir);
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 1280;
      naturalHeight = 720;
      src = "";
      decode() {
        return Promise.resolve();
      }
    },
  );
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:original"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value: vi.fn(),
  });
});
afterEach(() => vi.unstubAllGlobals());
function montar() {
  render(
    <CargarImagen
      cerrar={cerrar}
      guardada={guardada}
      actividad={vi.fn()}
      accesoRechazado={vi.fn()}
    />,
  );
}
function elegir(
  archivo = new File(["original"], "imagen.png", { type: "image/png" }),
) {
  fireEvent.change(screen.getByLabelText("Archivo de imagen"), {
    target: { files: [archivo] },
  });
  return archivo;
}
describe("Carga original sin conversión", () => {
  it("envía el archivo original y UUID; nunca solicita preparación", async () => {
    pedir.mockResolvedValue(respuesta({ id_recurso_multimedia: "imagen" }));
    montar();
    const original = elegir();
    await screen.findByText(/Apta para portada/);
    fireEvent.change(screen.getByLabelText("Crédito de origen"), {
      target: { value: "Autor" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar imagen" }));
    await waitFor(() => expect(guardada).toHaveBeenCalled());
    expect(pedir).toHaveBeenCalledTimes(1);
    const [url, opciones] = pedir.mock.calls[0];
    expect(url).toBe("/api/multimedia/imagenes");
    const datos = opciones?.body as FormData;
    expect(datos.get("archivo")).toBe(original);
    expect(datos.get("id_operacion")).toMatch(/^[0-9a-f-]{36}$/);
    expect(cerrar).toHaveBeenCalled();
  });
  it("rechaza más de 2 MB antes de enviar", async () => {
    montar();
    elegir(
      new File([new Uint8Array(2000001)], "grande.png", { type: "image/png" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("2 MB");
    expect(pedir).not.toHaveBeenCalled();
  });
  it("reintenta con la misma operación cuando se pierde la respuesta", async () => {
    pedir
      .mockRejectedValueOnce(new Error("red"))
      .mockResolvedValueOnce(respuesta({ id_recurso_multimedia: "imagen" }));
    montar();
    elegir();
    await screen.findByText(/Apta para portada/);
    fireEvent.change(screen.getByLabelText("Crédito de origen"), {
      target: { value: "Autor" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar imagen" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Guardar imagen" }));
    await waitFor(() => expect(guardada).toHaveBeenCalled());
    const ids = pedir.mock.calls.map(([, o]) =>
      (o?.body as FormData).get("id_operacion"),
    );
    expect(ids[0]).toBe(ids[1]);
  });
  it("permite cancelar sin iniciar cargas", () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(cerrar).toHaveBeenCalled();
    expect(pedir).not.toHaveBeenCalled();
  });
});
