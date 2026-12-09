import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FormularioNoticia } from "./FormularioNoticia";
import { HistorialNoticia } from "./HistorialNoticia";
import { MisTemas } from "../temas/MisTemas";
import { fechaEcuador, fechaUTC } from "./propuesta";
import {
  catalogoPrueba,
  idNoticiaPrueba,
  noticiaPrueba,
  respuestaEditorial as respuesta,
} from "./fixtures-editoriales";
import type { Noticia } from "./modelos";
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
function preparada(): Noticia {
  const n = noticiaPrueba();
  Object.assign(n.versiones[0], {
    modalidad_propuesta: "inmediata",
    publicacion_propuesta_en: null,
    retiro_propuesto_en: null,
    destacado_propuesto: false,
    mostrar_portada_en_tarjeta: true,
  });
  return n;
}
function pendiente(n = preparada()) {
  return {
    ...n,
    versiones: [
      {
        ...n.versiones[0],
        estado_trabajo: "pendiente_aprobacion",
        enviada_en: "2030-01-01T15:00:00.000Z",
      },
    ],
  };
}
beforeEach(() => {
  fetchPrueba.mockReset();
  actividad.mockReset();
  accesoRechazado.mockReset();
  cambios.mockReset();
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
});
afterEach(() => vi.unstubAllGlobals());
async function abrir(n = preparada()) {
  fetchPrueba.mockImplementation(async (url) =>
    respuesta(catalogoPrueba(String(url)) ?? n),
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
function confirmacion() {
  return screen.getByRole("dialog", { name: "Enviar a revisión" });
}
describe("Propuesta y envío desde el frontend", () => {
  it("guarda fecha de Ecuador como UTC, retiro y preferencias de portada", async () => {
    await abrir();
    fireEvent.click(
      screen.getByRole("radio", { name: "Programar publicación" }),
    );
    fireEvent.change(screen.getByLabelText(/Fecha y hora de publicación/), {
      target: { value: "2030-01-01T10:30" },
    });
    fireEvent.change(screen.getByLabelText(/Retiro automático \(opcional\)/), {
      target: { value: "2030-01-02T11:00" },
    });
    fireEvent.click(screen.getByLabelText("Proponer destacar en portada"));
    fireEvent.click(screen.getByLabelText("Mostrar portada en la tarjeta"));
    expect(
      screen.getByRole("button", { name: "Enviar a revisión" }),
    ).toBeDisabled();
    const n = preparada();
    Object.assign(n.versiones[0], {
      modalidad_propuesta: "programada",
      publicacion_propuesta_en: "2030-01-01T15:30:00.000Z",
      retiro_propuesto_en: "2030-01-02T16:00:00.000Z",
      destacado_propuesto: true,
      mostrar_portada_en_tarjeta: false,
    });
    fetchPrueba.mockResolvedValueOnce(respuesta(n));
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await screen.findByText(/Borrador guardado/);
    expect(
      JSON.parse(String(fetchPrueba.mock.calls.at(-1)?.[1]?.body)),
    ).toEqual({
      modalidad_propuesta: "programada",
      publicacion_propuesta_en: "2030-01-01T15:30:00.000Z",
      retiro_propuesto_en: "2030-01-02T16:00:00.000Z",
      destacado_propuesto: true,
      mostrar_portada_en_tarjeta: false,
    });
    expect(
      screen.getByRole("button", { name: "Enviar a revisión" }),
    ).toBeEnabled();
  });
  it("limpia el horario programado al elegir publicar al aprobar", async () => {
    const n = preparada();
    Object.assign(n.versiones[0], {
      modalidad_propuesta: "programada",
      publicacion_propuesta_en: "2030-01-01T15:00:12.123Z",
    });
    await abrir(n);
    fireEvent.click(screen.getByRole("radio", { name: "Publicar al aprobar" }));
    fetchPrueba.mockResolvedValueOnce(respuesta(preparada()));
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await screen.findByText(/Borrador guardado/);
    expect(
      JSON.parse(String(fetchPrueba.mock.calls.at(-1)?.[1]?.body)),
    ).toEqual({
      modalidad_propuesta: "inmediata",
      publicacion_propuesta_en: null,
    });
  });
  it("conserva los segundos de un horario existente al guardar un cambio de título", async () => {
    const n = preparada();
    Object.assign(n.versiones[0], {
      modalidad_propuesta: "programada",
      publicacion_propuesta_en: "2030-01-01T15:00:12.123Z",
    });
    await abrir(n);
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Otro título" },
    });
    fetchPrueba.mockResolvedValueOnce(respuesta(n));
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await screen.findByText(/Borrador guardado/);
    expect(
      JSON.parse(String(fetchPrueba.mock.calls.at(-1)?.[1]?.body)),
    ).toEqual({ titulo: "Otro título" });
  });
  it("confirma el envío, bloquea el formulario y conserva la vista previa", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "Enviar a revisión" }));
    expect(
      within(confirmacion()).getByText(/Enviar no publica/),
    ).toBeInTheDocument();
    fetchPrueba.mockResolvedValueOnce(respuesta(pendiente()));
    fireEvent.click(
      within(confirmacion()).getByRole("button", { name: "Confirmar envío" }),
    );
    await screen.findByRole("heading", { name: "Consultar noticia" });
    expect(fetchPrueba).toHaveBeenLastCalledWith(
      "/api/noticias/" + idNoticiaPrueba + "/enviar-revision",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          id_version_noticia: preparada().versiones[0].id_version_noticia,
        }),
      }),
    );
    expect(screen.getByLabelText("Título")).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Seleccionar de biblioteca" }),
    ).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Enviar a revisión" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Vista previa guardada" }),
    ).toBeEnabled();
  });
  it("cancelar la confirmación no realiza ningún envío", async () => {
    await abrir();
    const llamadas = fetchPrueba.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Enviar a revisión" }));
    fireEvent.click(
      within(confirmacion()).getByRole("button", { name: "Cancelar" }),
    );
    expect(fetchPrueba).toHaveBeenCalledTimes(llamadas);
    expect(screen.getByLabelText("Título")).toBeEnabled();
  });
  it("muestra los requisitos devueltos por la API y permite volver a corregir", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "Enviar a revisión" }));
    fetchPrueba.mockResolvedValueOnce(
      respuesta(
        {
          message:
            "Completa el contenido y la propuesta antes de enviar a revisión.",
          errores: [
            {
              campo: "portada",
              codigo: "PORTADA_REQUERIDA",
              mensaje: "El contenido visual requiere una portada.",
            },
          ],
        },
        400,
      ),
    );
    fireEvent.click(
      within(confirmacion()).getByRole("button", { name: "Confirmar envío" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El contenido visual requiere una portada.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Volver a corregir" }));
    expect(screen.getByLabelText("Título")).toBeEnabled();
    expect(screen.getByLabelText("Título")).toHaveValue("Feria comunitaria");
  });
  it("muestra Reenviar a revisión para una versión devuelta", async () => {
    const n = preparada();
    n.versiones[0].estado_trabajo = "devuelta";
    await abrir(n);
    fireEvent.click(
      screen.getByRole("button", { name: "Reenviar a revisión" }),
    );
    fetchPrueba.mockResolvedValueOnce(respuesta(pendiente(n)));
    fireEvent.click(
      within(
        screen.getByRole("dialog", { name: "Reenviar a revisión" }),
      ).getByRole("button", { name: "Confirmar reenvío" }),
    );
    await screen.findByRole("heading", { name: "Consultar noticia" });
  });
  it("impide enviar mientras hay cambios de imágenes sin guardar", async () => {
    const n = preparada();
    n.versiones[0].usos_multimedia = [
      {
        id_recurso_multimedia: "r1",
        funcion: "portada",
        orden: null,
        texto_alternativo: "Imagen inicial",
        credito: "Ana",
        pie: null,
        recurso: {
          id_recurso_multimedia: "r1",
          tipo: "imagen",
          proveedor: "cloudinary",
          ubicacion: "https://res.cloudinary.com/demo/image/upload/sample.jpg",
          identificador_externo: "sample",
          credito_origen: "Ana",
          ancho_px: 1200,
          alto_px: 675,
          tamano_bytes: 20000,
        },
      },
    ];
    await abrir(n);
    fireEvent.change(screen.getByLabelText("Texto alternativo"), {
      target: { value: "Una descripción nueva" },
    });
    expect(
      screen.getByRole("button", { name: "Enviar a revisión" }),
    ).toBeDisabled();
    expect(
      screen.getByText(/Guarda los datos y las imágenes/),
    ).toBeInTheDocument();
  });
  it("permite recargar la noticia después de un conflicto de envío", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "Enviar a revisión" }));
    fetchPrueba.mockResolvedValueOnce(
      respuesta({ message: "La noticia cambió durante la comprobación." }, 409),
    );
    fireEvent.click(
      within(confirmacion()).getByRole("button", { name: "Confirmar envío" }),
    );
    await screen.findByText("La noticia cambió durante la comprobación.");
    expect(
      within(confirmacion()).getByRole("button", { name: "Confirmar envío" }),
    ).toBeDisabled();
    fetchPrueba.mockImplementation(async (url) =>
      respuesta(catalogoPrueba(String(url)) ?? pendiente()),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Volver a consultar la noticia" }),
    );
    await screen.findByRole("heading", { name: "Consultar noticia" });
  });
  it.each([401, 403])(
    "vuelve a comprobar el acceso al recibir %s en el envío",
    async (codigo) => {
      await abrir();
      fireEvent.click(
        screen.getByRole("button", { name: "Enviar a revisión" }),
      );
      fetchPrueba.mockResolvedValueOnce(respuesta({}, codigo));
      fireEvent.click(
        within(confirmacion()).getByRole("button", { name: "Confirmar envío" }),
      );
      await waitFor(() => expect(accesoRechazado).toHaveBeenCalledOnce());
    },
  );
});

describe("Pendientes e historial", () => {
  it("incluye pendientes y cerradas en Mis temas y permite filtrar pendientes", async () => {
    fetchPrueba.mockResolvedValue(
      respuesta({
        pagina: 1,
        limite: 5,
        total: 1,
        total_paginas: 1,
        elementos: [pendiente()],
      }),
    );
    render(
      <MisTemas actividad={actividad} accesoRechazado={accesoRechazado} />,
    );
    await screen.findByRole("link", { name: "Feria comunitaria" });
    expect(
      screen.getByText("Pendiente de aprobación", { selector: ".estado-tema" }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Estado de trabajo"), {
      target: { value: "pendiente_aprobacion" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() =>
      expect(String(fetchPrueba.mock.calls.at(-1)?.[0])).toContain(
        "estado_trabajo=pendiente_aprobacion",
      ),
    );
    expect(screen.getByRole("option", { name: "Cerrada" })).toBeInTheDocument();
  });
  it("consulta el historial bajo demanda y pagina los eventos con su actor y estados", async () => {
    fetchPrueba.mockImplementation(async (url) => {
      const pagina = new URL(String(url), "http://localhost").searchParams.get(
        "pagina",
      );
      return respuesta({
        pagina: Number(pagina),
        total: 11,
        total_paginas: 2,
        elementos: [
          {
            id_evento_historial: "evento-" + pagina,
            accion: pagina === "1" ? "borrador_enviado" : "borrador_reenviado",
            ocurrido_en: "2030-01-01T15:00:00Z",
            origen: "usuario",
            motivo: null,
            actor: { nombre_usuario: "Editor de ejemplo" },
            detalle: {
              estado_anterior: pagina === "1" ? "borrador" : "devuelta",
              estado_nuevo: "pendiente_aprobacion",
              version_enviada: preparada().versiones[0],
            },
          },
        ],
      });
    });
    render(
      <HistorialNoticia
        id={idNoticiaPrueba}
        revision={0}
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    expect(fetchPrueba).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Historial de la noticia"));
    await screen.findByRole("heading", { name: "Enviado a revisión" });
    expect(screen.getByText(/Borrador → Pendiente/)).toBeInTheDocument();
    expect(screen.getByText(/Editor de ejemplo/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await screen.findByRole("heading", { name: "Reenviado a revisión" });
    expect(String(fetchPrueba.mock.calls.at(-1)?.[0])).toContain("pagina=2");
  });
  it("permite reintentar un historial que falló por conexión", async () => {
    fetchPrueba
      .mockRejectedValueOnce(new Error("Sin conexión"))
      .mockResolvedValue(
        respuesta({ pagina: 1, total: 0, total_paginas: 0, elementos: [] }),
      );
    render(
      <HistorialNoticia
        id={idNoticiaPrueba}
        revision={0}
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    fireEvent.click(screen.getByText("Historial de la noticia"));
    await screen.findByRole("alert");
    fireEvent.click(
      screen.getByRole("button", { name: "Actualizar historial" }),
    );
    expect(
      await screen.findByText("Todavía no hay eventos registrados."),
    ).toBeInTheDocument();
  });
});
describe("Fechas de la propuesta", () => {
  it("convierte hora editorial a UTC y presenta UTC en hora de Ecuador", () => {
    expect(fechaUTC("2030-01-01T10:30")).toBe("2030-01-01T15:30:00.000Z");
    expect(fechaEcuador("2030-01-01T15:30:12.123Z")).toBe("2030-01-01T10:30");
    expect(fechaUTC("")).toBeNull();
  });
});
