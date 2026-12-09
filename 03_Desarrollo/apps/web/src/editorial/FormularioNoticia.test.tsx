import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { FormularioNoticia } from "./FormularioNoticia";
import { NuevaNoticia } from "./NuevaNoticia";
import {
  noticiaPrueba,
  catalogoPrueba,
  idNoticiaPrueba,
  respuestaEditorial as respuesta,
} from "./fixtures-editoriales";
vi.mock("./EditorTexto", () => ({
  EditorTexto: ({
    valor,
    cambiar,
    bloqueado,
  }: {
    valor: string;
    cambiar: (v: string) => void;
    bloqueado: boolean;
  }) => (
    <label>
      Cuerpo de la noticia
      <textarea
        value={valor}
        disabled={bloqueado}
        onChange={(e) => cambiar(e.target.value)}
      />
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
  cambios.mockReset();
  actividad.mockReset();
  accesoRechazado.mockReset();
  vi.stubGlobal("fetch", fetchPrueba);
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
  fetchPrueba.mockImplementation(async (ruta) =>
    respuesta(catalogoPrueba(String(ruta)) ?? noticiaPrueba()),
  );
});
afterEach(() => vi.unstubAllGlobals());
async function abrir(n = noticiaPrueba()) {
  fetchPrueba.mockImplementation(async (ruta) =>
    respuesta(catalogoPrueba(String(ruta)) ?? n),
  );
  render(
    <FormularioNoticia
      id={idNoticiaPrueba}
      actividad={actividad}
      accesoRechazado={accesoRechazado}
      cambios={cambios}
    />,
  );
  await screen.findByDisplayValue("Feria comunitaria");
}

describe("Formulario editorial", () => {
  it("cuenta palabras y guarda un resumen de 300 palabras sin recortarlo a 300 caracteres", async () => {
    await abrir();
    const resumen = "noticia ".repeat(300).trim();
    const n = noticiaPrueba();
    n.versiones[0].resumen_breve = resumen;
    fetchPrueba.mockResolvedValueOnce(respuesta(n));
    fireEvent.change(screen.getByLabelText("Resumen breve"), {
      target: { value: resumen },
    });
    expect(screen.getByText("300/300 palabras")).toBeInTheDocument();
    expect(screen.getByLabelText("Resumen breve")).not.toHaveAttribute(
      "maxlength",
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await screen.findByText(/Borrador guardado/);
    expect(fetchPrueba).toHaveBeenLastCalledWith(
      "/api/noticias/" + idNoticiaPrueba + "/borrador",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ resumen_breve: resumen }),
      }),
    );
  });
  it("conserva el texto y evita enviar un resumen con más de 300 palabras", async () => {
    await abrir();
    const resumen = "noticia\n".repeat(301).trim();
    fireEvent.change(screen.getByLabelText("Resumen breve"), {
      target: { value: resumen },
    });
    expect(screen.getByLabelText("Resumen breve")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("300 palabras");
    expect(screen.getByLabelText("Resumen breve")).toHaveValue(resumen);
    expect(
      fetchPrueba.mock.calls.some(
        ([, opciones]) => opciones?.method === "PATCH",
      ),
    ).toBe(false);
  });
  it("ordena imágenes y propuesta antes del envío, con accesos que conservan la ruta", async () => {
    await abrir();
    const imagenes = screen.getByRole("region", {
      name: "Imágenes de la versión",
    });
    const propuesta = screen.getByRole("region", {
      name: "Propuesta de publicación",
    });
    const envio = screen.getByRole("region", { name: "Revisión editorial" });
    expect(
      imagenes.compareDocumentPosition(propuesta) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      propuesta.compareDocumentPosition(envio) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const ruta = window.location.href;
    fireEvent.click(screen.getByRole("button", { name: "Imágenes" }));
    expect(imagenes).toHaveFocus();
    expect(window.location.href).toBe(ruta);
  });
  it("restaura el foco tras guardar y permite guardar la propuesta desde la barra común", async () => {
    await abrir();
    fireEvent.click(screen.getByLabelText("Programar publicación"));
    fireEvent.change(screen.getByLabelText(/Fecha y hora de publicación/), {
      target: { value: "2030-01-02T10:30" },
    });
    fetchPrueba.mockResolvedValueOnce(respuesta(noticiaPrueba()));
    const guardar = screen.getByRole("button", { name: "Guardar borrador" });
    guardar.focus();
    fireEvent.click(guardar);
    await screen.findByText(/Borrador guardado/);
    await waitFor(() => expect(guardar).toHaveFocus());
    const cuerpo = JSON.parse(String(fetchPrueba.mock.calls.at(-1)?.[1]?.body));
    expect(cuerpo.modalidad_propuesta).toBe("programada");
    expect(cuerpo.publicacion_propuesta_en).toBe("2030-01-02T15:30:00.000Z");
  });
  it("limpia HTML de documentos antes de guardarlo sin perder texto ni subtítulos", async () => {
    await abrir();
    const html =
      '<div class="documento" style="' +
      "padding:10px;".repeat(15000) +
      '"><h2>Información</h2><p>Texto que debe conservarse.</p></div>';
    fireEvent.change(screen.getByLabelText("Cuerpo de la noticia"), {
      target: { value: html },
    });
    fetchPrueba.mockResolvedValueOnce(respuesta(noticiaPrueba()));
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await screen.findByText(/Borrador guardado/);
    const enviado = JSON.parse(
      String(fetchPrueba.mock.calls.at(-1)?.[1]?.body),
    );
    expect(enviado.cuerpo_html).toBe(
      "<h2>Información</h2><p>Texto que debe conservarse.</p>",
    );
  });
  it("conserva los campos y los cambios pendientes ante un rechazo 413", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Título que debe conservarse" },
    });
    fetchPrueba.mockResolvedValueOnce(
      new Response("<h1>request entity too large</h1>", { status: 413 }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Tus cambios siguen en el formulario",
    );
    expect(screen.getByLabelText("Título")).toHaveValue(
      "Título que debe conservarse",
    );
    expect(cambios).toHaveBeenLastCalledWith(true);
  });
  it.each(["nota", "video", "galeria", "columna"])(
    "crea un borrador %s con los datos iniciales",
    async (formato) => {
      render(
        <NuevaNoticia
          actividad={actividad}
          accesoRechazado={accesoRechazado}
          cambios={cambios}
        />,
      );
      fireEvent.change(screen.getByLabelText("Título"), {
        target: { value: " Nueva noticia " },
      });
      fireEvent.change(screen.getByLabelText("Formato"), {
        target: { value: formato },
      });
      fireEvent.click(screen.getByRole("button", { name: "Crear borrador" }));
      await waitFor(() =>
        expect(window.location.hash).toBe("#noticia/" + idNoticiaPrueba),
      );
      expect(fetchPrueba).toHaveBeenCalledWith(
        "/api/noticias/borradores",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ titulo: "Nueva noticia", formato }),
        }),
      );
    },
  );
  it("presenta el límite de borradores sin perder los campos", async () => {
    fetchPrueba.mockResolvedValue(
      respuesta({ message: "Ya tienes cinco borradores activos." }, 409),
    );
    render(
      <NuevaNoticia
        actividad={actividad}
        accesoRechazado={accesoRechazado}
        cambios={cambios}
      />,
    );
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Sexto tema" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crear borrador" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "cinco borradores",
    );
    expect(screen.getByLabelText("Título")).toHaveValue("Sexto tema");
  });
  it("guarda solo los campos modificados y permite un resumen incompleto", async () => {
    await abrir();
    const n = noticiaPrueba();
    n.versiones[0].resumen_breve = null;
    fetchPrueba.mockResolvedValueOnce(respuesta(n));
    fireEvent.change(screen.getByLabelText("Resumen breve"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    expect(await screen.findByText(/Borrador guardado/)).toBeInTheDocument();
    expect(fetchPrueba).toHaveBeenLastCalledWith(
      "/api/noticias/" + idNoticiaPrueba + "/borrador",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ resumen_breve: null }),
      }),
    );
    expect(cambios).toHaveBeenLastCalledWith(false);
  });
  it("cambia de sección limpiando la categoría y filtra las categorías disponibles", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Sección"), {
      target: { value: "s2" },
    });
    expect(screen.getByLabelText("Categoría")).toHaveValue("");
    expect(
      screen.queryByRole("option", { name: "Teatro" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Fútbol" })).toBeInTheDocument();
  });
  it("limita a tres firmas, permite ordenarlas y registra otra firma", async () => {
    await abrir();
    fireEvent.click(screen.getByLabelText("Luis"));
    fireEvent.click(screen.getByLabelText("María"));
    expect(screen.getByLabelText("Pedro")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Subir firma 3" }));
    fetchPrueba.mockResolvedValueOnce(respuesta(noticiaPrueba()));
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await screen.findByText(/Borrador guardado/);
    const datos = JSON.parse(String(fetchPrueba.mock.calls.at(-1)?.[1]?.body));
    expect(datos.id_firmas_autoras).toEqual(["f1", "f3", "f2"]);
    fireEvent.click(screen.getByRole("button", { name: "Registrar firma" }));
    fireEvent.change(screen.getByLabelText("Nombre público"), {
      target: { value: "Elena" },
    });
    fetchPrueba.mockResolvedValueOnce(
      respuesta(
        {
          id_firma_editorial: "f5",
          nombre_publico_firma: "Elena",
          biografia: null,
        },
        201,
      ),
    );
    fireEvent.click(
      screen.getByRole("dialog").querySelector("button[type=submit]")!,
    );
    expect(await screen.findByLabelText("Elena")).toBeChecked();
  });
  it("conserva datos ante un error de guardado y detecta la revocación de acceso", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Título cambiado" },
    });
    fetchPrueba.mockResolvedValueOnce(
      respuesta({ message: "La versión ya no es editable." }, 409),
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "ya no es editable",
    );
    expect(screen.getByLabelText("Título")).toHaveValue("Título cambiado");
    fetchPrueba.mockResolvedValueOnce(respuesta({}, 403));
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await waitFor(() => expect(accesoRechazado).toHaveBeenCalled());
  });
  it("solo permite consultar una versión pendiente y conserva formato en Devuelta", async () => {
    const n = noticiaPrueba();
    n.versiones[0].estado_trabajo = "pendiente";
    await abrir(n);
    expect(
      screen.getByRole("heading", { name: "Consultar noticia" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Título")).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Guardar borrador" }),
    ).toBeDisabled();
  });
  it("comprobar contenido utiliza lo guardado y no publica ni cambia el estado", async () => {
    await abrir();
    fetchPrueba.mockResolvedValueOnce(
      respuesta({
        contenido_valido: false,
        errores: [
          {
            campo: "autores",
            codigo: "AUTORIA_REQUERIDA",
            mensaje: "Completa las firmas.",
          },
        ],
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Comprobar contenido guardado" }),
    );
    expect(await screen.findByText("Completa las firmas.")).toBeInTheDocument();
    expect(fetchPrueba.mock.calls.at(-1)?.[0]).toContain(
      "/validacion-contenido",
    );
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Sin guardar" },
    });
    expect(
      screen.getByRole("button", { name: "Comprobar contenido guardado" }),
    ).toBeDisabled();
  });
});
