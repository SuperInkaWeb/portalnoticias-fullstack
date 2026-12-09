import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { CargarImagen } from "./CargarImagen";
import { respuestaEditorial as respuesta } from "./fixtures-editoriales";

const peticion = vi.fn<typeof fetch>();
const cerrar = vi.fn(),
  guardada = vi.fn(),
  actividad = vi.fn(),
  accesoRechazado = vi.fn();
const datos = {
  original: {
    tamano_bytes: 3_000_000,
    ancho_px: 3200,
    alto_px: 2400,
    formato: "jpeg",
  },
  resultado: {
    tamano_bytes: 9,
    ancho_px: 1920,
    alto_px: 1440,
    formato: "webp",
  },
  decision: "reducida_y_comprimida",
  aviso: null,
  calidad: 85,
  intentos: 1,
  tipo: "image/webp",
  contenido_base64: btoa("preparada"),
  conservar_original_permitido: true,
};
const recurso = {
  id_recurso_multimedia: "r1",
  tamano_bytes: 9,
  ancho_px: 1920,
  alto_px: 1440,
  credito_origen: "María Pérez",
};
function montar() {
  return render(
    <CargarImagen
      cerrar={cerrar}
      guardada={guardada}
      actividad={actividad}
      accesoRechazado={accesoRechazado}
    />,
  );
}
function elegir(
  archivo = new File([new Uint8Array(3_000_000)], "foto.jpg", {
    type: "image/jpeg",
  }),
) {
  fireEvent.change(screen.getByLabelText("Archivo de imagen"), {
    target: { files: [archivo] },
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", peticion);
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:imagen-prueba"),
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
    value: function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    },
  });
  peticion.mockReset();
  peticion.mockImplementation(async (ruta) =>
    respuesta(String(ruta).endsWith("/preparar") ? datos : recurso),
  );
});
afterEach(() => vi.unstubAllGlobals());
describe("Modal de carga unificado", () => {
  it("prepara originales mayores de 2 MB y no los guarda hasta confirmar", async () => {
    montar();
    elegir();
    await screen.findByText(
      "Reducimos las dimensiones y preparamos una copia WebP.",
    );
    expect(peticion).toHaveBeenCalledTimes(1);
    expect(peticion.mock.calls[0][0]).toBe("/api/multimedia/imagenes/preparar");
    const cuerpo = peticion.mock.calls[0][1]?.body as FormData;
    expect((cuerpo.get("archivo") as File).size).toBe(3_000_000);
    expect(
      await screen.findByAltText("Vista previa de la imagen preparada"),
    ).toBeInTheDocument();
    expect(guardada).not.toHaveBeenCalled();
  });
  it("envía la copia preparada con crédito y evita guardados repetidos", async () => {
    montar();
    elegir();
    await screen.findByText(
      "Reducimos las dimensiones y preparamos una copia WebP.",
    );
    fireEvent.change(screen.getByLabelText("Crédito de origen"), {
      target: { value: " María Pérez " },
    });
    const boton = screen.getByRole("button", { name: "Guardar en biblioteca" });
    fireEvent.click(boton);
    fireEvent.click(boton);
    await screen.findByText("Ya está en tu biblioteca");
    const cargas = peticion.mock.calls.filter(
      ([ruta]) => ruta === "/api/multimedia/imagenes",
    );
    expect(cargas).toHaveLength(1);
    const cuerpo = cargas[0][1]?.body as FormData;
    expect((cuerpo.get("archivo") as File).type).toBe("image/webp");
    expect((cuerpo.get("archivo") as File).size).toBe(9);
    expect(cuerpo.get("credito_origen")).toBe("María Pérez");
    expect(guardada).toHaveBeenCalledWith(recurso);
    expect(screen.queryByText(/Probar la entrega/)).not.toBeInTheDocument();
  });
  it("rechaza originales mayores a 10 MB sin consultar al servidor", async () => {
    montar();
    elegir(
      new File([new Uint8Array(10_000_001)], "grande.png", {
        type: "image/png",
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("10 MB");
    expect(peticion).not.toHaveBeenCalled();
  });
  it("conserva el crédito y muestra el aviso del servidor sin esconder la comparación", async () => {
    peticion.mockResolvedValue(
      respuesta({
        ...datos,
        aviso: "Supera el objetivo de 800 KB. Revisa el resultado.",
      }),
    );
    montar();
    elegir();
    await screen.findByText(/Supera el objetivo/);
    fireEvent.change(screen.getByLabelText("Crédito de origen"), {
      target: { value: "Autora" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Guardar en biblioteca" }),
    );
    await waitFor(() => expect(guardada).toHaveBeenCalled());
  });
  it("bloquea guardar con ajustes sin aplicar y permite volver al automático", async () => {
    montar();
    elegir();
    await screen.findByAltText("Vista previa de la imagen preparada");
    fireEvent.click(screen.getByText("Ajustar imagen"));
    fireEvent.change(screen.getByLabelText("Formato"), {
      target: { value: "image/jpeg" },
    });
    expect(
      screen.getByRole("button", { name: "Guardar en biblioteca" }),
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Volver al automático" }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Guardar en biblioteca" }),
      ).toBeEnabled(),
    );
    expect(peticion).toHaveBeenCalledTimes(2);
  });
  it("notifica sesión rechazada y no ofrece un archivo sin preparar", async () => {
    peticion.mockResolvedValue(
      respuesta({ message: "Primero inicia sesión." }, 401),
    );
    montar();
    elegir();
    await waitFor(() => expect(accesoRechazado).toHaveBeenCalledOnce());
    expect(
      screen.getByRole("button", { name: "Guardar en biblioteca" }),
    ).toBeDisabled();
    expect(guardada).not.toHaveBeenCalled();
  });
  it("exige crédito antes de enviar a Cloudinary", async () => {
    montar();
    elegir();
    await screen.findByAltText("Vista previa de la imagen preparada");
    fireEvent.click(
      screen.getByRole("button", { name: "Guardar en biblioteca" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("crédito");
    expect(peticion).toHaveBeenCalledTimes(1);
  });
});
