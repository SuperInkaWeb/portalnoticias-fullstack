import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { VistaPrevia } from "./VistaPrevia";
import { FormularioNoticia } from "./FormularioNoticia";
import { App } from "../App";
import {
  noticiaPrueba,
  catalogoPrueba,
  idNoticiaPrueba,
  respuestaEditorial as respuesta,
} from "./fixtures-editoriales";
import { htmlSeguro, urlVideo } from "./seguridad-html";
vi.mock("./EditorTexto", () => ({
  EditorTexto: ({
    valor,
    cambiar,
  }: {
    valor: string;
    cambiar: (v: string) => void;
  }) => (
    <label>
      Cuerpo de la noticia
      <textarea value={valor} onChange={(e) => cambiar(e.target.value)} />
    </label>
  ),
}));
const fetchPrueba = vi.fn<typeof fetch>();
const actividad = vi.fn();
const accesoRechazado = vi.fn();
const cambios = vi.fn();
beforeEach(() => {
  window.history.replaceState({}, "", "/");
  fetchPrueba.mockReset();
  accesoRechazado.mockReset();
  vi.stubGlobal("fetch", fetchPrueba);
  fetchPrueba.mockImplementation(async (ruta) =>
    respuesta(catalogoPrueba(String(ruta)) ?? noticiaPrueba()),
  );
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
});
afterEach(() => vi.unstubAllGlobals());
describe("Vista previa privada", () => {
  it("permite cancelar la salida sin descartar los cambios de la noticia", async () => {
    window.history.replaceState({}, "", "/#noticia/" + idNoticiaPrueba);
    fetchPrueba.mockImplementation(async (ruta) =>
      respuesta(
        String(ruta) === "/api/auth/sesion"
          ? { autenticado: true, nombre: "Editor", rol: "editor" }
          : (catalogoPrueba(String(ruta)) ?? noticiaPrueba()),
      ),
    );
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<App />);
    await screen.findByDisplayValue("Feria comunitaria");
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Edición pendiente" },
    });
    await act(async () => {
      window.history.replaceState({}, "", "/#inicio");
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(confirmar).toHaveBeenCalledOnce();
    expect(window.location.hash).toBe("#noticia/" + idNoticiaPrueba);
    expect(screen.getByLabelText("Título")).toHaveValue("Edición pendiente");
  });
  it.each(["nota", "video", "galeria", "columna"] as const)(
    "presenta el formato %s y consulta solo datos guardados",
    async (formato) => {
      const n = noticiaPrueba();
      n.versiones[0].formato = formato;
      if (formato === "video")
        n.versiones[0].usos_multimedia = [
          {
            id_recurso_multimedia: "video",
            funcion: "video_principal",
            orden: null,
            texto_alternativo: null,
            credito: null,
            pie: null,
            recurso: {
              id_recurso_multimedia: "video",
              tipo: "video",
              proveedor: "youtube",
              ubicacion: "https://www.youtube.com/watch?v=M7lc1UVf-VE",
              identificador_externo: "M7lc1UVf-VE",
              credito_origen: "Canal",
              ancho_px: null,
              alto_px: null,
              tamano_bytes: null,
            },
          },
        ];
      fetchPrueba.mockImplementation(async (ruta) =>
        respuesta(catalogoPrueba(String(ruta)) ?? n),
      );
      render(
        <VistaPrevia
          id={idNoticiaPrueba}
          actividad={actividad}
          accesoRechazado={accesoRechazado}
        />,
      );
      await screen.findByRole("heading", { name: "Feria comunitaria" });
      expect(screen.getByText("Contenido guardado.")).toBeInTheDocument();
      expect(screen.getAllByText("Ana").length).toBeGreaterThan(0);
      expect(screen.getByText(/no publica ni aprueba/)).toBeInTheDocument();
      if (formato === "video") {
        expect(
          screen.getByTitle("Vídeo principal de la noticia"),
        ).toHaveAttribute("src", "https://www.youtube.com/embed/M7lc1UVf-VE");
        expect(screen.getByTitle("Vídeo principal de la noticia")).toHaveAttribute(
          "referrerpolicy", "strict-origin-when-cross-origin",
        );
        expect(screen.getByRole("link", { name: /Ver en YouTube/ })).toHaveAttribute(
          "href", "https://www.youtube.com/watch?v=M7lc1UVf-VE",
        );
      }
      if (formato === "galeria")
        expect(
          screen.getByRole("region", { name: "Galería de la noticia" }),
        ).toBeInTheDocument();
      if (formato === "columna")
        expect(screen.getByText("Periodista")).toBeInTheDocument();
      expect(
        fetchPrueba.mock.calls.every(
          ([, opciones]) => opciones?.method === "GET",
        ),
      ).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Móvil" }));
      expect(screen.getByRole("article")).toHaveClass("vista-movil");
    },
  );
  it("abre lo guardado en una ventana y conserva los campos sin guardar del formulario", async () => {
    render(
      <FormularioNoticia
        id={idNoticiaPrueba}
        actividad={actividad}
        accesoRechazado={accesoRechazado}
        cambios={cambios}
      />,
    );
    await screen.findByDisplayValue("Feria comunitaria");
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Título sin guardar" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Vista previa guardada" }),
    );
    const ventana = await screen.findByRole("dialog", {
      name: "Vista previa del contenido guardado",
    });
    await within(ventana).findByRole("heading", { name: "Feria comunitaria" });
    expect(
      within(ventana).queryByText("Título sin guardar"),
    ).not.toBeInTheDocument();
    fireEvent.click(
      within(ventana).getByRole("button", { name: "Volver al formulario" }),
    );
    expect(screen.getByLabelText("Título")).toHaveValue("Título sin guardar");
    expect(cambios).toHaveBeenLastCalledWith(true);
  });
  it("retira scripts, eventos, estilos y medios de proveedores ajenos", () => {
    const limpio = htmlSeguro(
      '<p style="position:fixed" onclick="alert(1)">Texto</p><script>alert(2)</script><img src="https://evil.example/foto.jpg" onerror="alert(3)"><iframe src="https://evil.example/"></iframe><a href="javascript:alert(4)">Enlace</a><iframe src="https://www.youtube.com/embed/M7lc1UVf-VE?autoplay=1"></iframe>',
    );
    expect(limpio).not.toMatch(
      /<script|onclick|onerror|style=|evil\.example|autoplay|javascript:/,
    );
    expect(limpio).toContain("https://www.youtube.com/embed/M7lc1UVf-VE");
    const contenido = document.createElement("div");
    contenido.innerHTML = limpio;
    expect(contenido.querySelector("iframe")).toHaveAttribute(
      "referrerpolicy", "strict-origin-when-cross-origin",
    );
    expect(
      urlVideo("https://youtube.com.evil.example/watch?v=M7lc1UVf-VE"),
    ).toBeUndefined();
  });
  it.each([401, 403])(
    "no muestra contenido cuando recibe %s",
    async (codigo) => {
      fetchPrueba.mockResolvedValue(respuesta({}, codigo));
      render(
        <VistaPrevia
          id={idNoticiaPrueba}
          actividad={actividad}
          accesoRechazado={accesoRechazado}
        />,
      );
      await waitFor(() => expect(accesoRechazado).toHaveBeenCalled());
      expect(screen.queryByRole("article")).not.toBeInTheDocument();
    },
  );
  it.each(["supervisor", "superadmin"])(
    "no permite abrir rutas editoriales con perfil %s",
    async (rol) => {
      window.history.replaceState({}, "", "/#vista-previa/" + idNoticiaPrueba);
      fetchPrueba.mockResolvedValue(
        respuesta({ autenticado: true, nombre: "Prueba", rol }),
      );
      render(<App />);
      await screen.findByRole("heading", { name: "Acceso restringido" });
      expect(fetchPrueba).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("article")).not.toBeInTheDocument();
    },
  );
});
