import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { BandejaRevision } from "./BandejaRevision";
import { RevisionNoticia } from "./RevisionNoticia";
import { DecisionEditorial } from "./DecisionEditorial";
import { FormularioNoticia } from "../editorial/FormularioNoticia";
import {
  noticiaPrueba,
  idNoticiaPrueba,
  catalogoPrueba,
  respuestaEditorial as respuesta,
} from "../editorial/fixtures-editoriales";
import type { NoticiaSupervision } from "./modelos";
vi.mock("../editorial/EditorTexto", () => ({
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
const fetchPrueba = vi.fn<typeof fetch>(),
  actividad = vi.fn(),
  accesoRechazado = vi.fn(),
  cambios = vi.fn(),
  cerrar = vi.fn(),
  completada = vi.fn(),
  recargar = vi.fn();
function pendiente(): NoticiaSupervision {
  const n = noticiaPrueba();
  Object.assign(n.versiones[0], {
    estado_trabajo: "pendiente_aprobacion",
    enviada_en: "2026-11-26T15:00:00Z",
    modalidad_propuesta: "inmediata",
    publicacion_propuesta_en: null,
    retiro_propuesto_en: null,
    destacado_propuesto: false,
  });
  return { ...n, revisiones: [], editor: { nombre_usuario: "Ana Editora" } };
}
function pagina(p = 1, total = 1) {
  return {
    pagina: p,
    limite: 5,
    total,
    total_paginas: total ? Math.ceil(total / 5) : 0,
    elementos: total ? [pendiente()] : [],
  };
}
beforeEach(() => {
  window.history.replaceState({}, "", "/");
  fetchPrueba.mockReset();
  [actividad, accesoRechazado, cambios, cerrar, completada, recargar].forEach(
    (x) => x.mockReset(),
  );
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
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function abrirDecision(
  tipo: "aprobar" | "devolver" = "aprobar",
  n = pendiente(),
) {
  render(
    <DecisionEditorial
      noticia={n}
      tipo={tipo}
      cerrar={cerrar}
      completada={completada}
      recargar={recargar}
      cambios={cambios}
      actividad={actividad}
      accesoRechazado={accesoRechazado}
    />,
  );
}
function ruta() {
  return "/api/supervision/noticias/" + idNoticiaPrueba;
}
describe("Bandeja y permisos de Supervisor", () => {
  it("la vista rápida de publicadas consulta todos los estados de trabajo y reinicia la página", async () => {
    fetchPrueba.mockImplementation(async (url) =>
      respuesta(catalogoPrueba(String(url)) ?? pagina()),
    );
    render(
      <BandejaRevision
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    await screen.findByText("Ana Editora");
    fireEvent.click(screen.getByRole("button", { name: "Publicadas" }));
    await waitFor(() =>
      expect(
        fetchPrueba.mock.calls.some(([u]) =>
          String(u).includes(
            "estado_trabajo=todos&pagina=1&limite=5&estado_publicacion=publicada",
          ),
        ),
      ).toBe(true),
    );
    expect(screen.getByLabelText("Estado de trabajo")).toHaveValue("todos");
    expect(screen.getByLabelText("Estado de publicación")).toHaveValue(
      "publicada",
    );
  });
  it("abre la bandeja del Supervisor y no ofrece herramientas de Editor o Superadmin", async () => {
    window.history.replaceState({}, "", "/#revision");
    fetchPrueba.mockImplementation(async (url) =>
      respuesta(
        String(url).endsWith("/sesion")
          ? { autenticado: true, nombre: "Sofía", rol: "supervisor" }
          : (catalogoPrueba(String(url)) ?? pagina()),
      ),
    );
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "Bandeja de revisión" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Ana Editora")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Nueva noticia" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Catálogos" }),
    ).not.toBeInTheDocument();
  });
  it.each(["editor"])(
    "el rol %s no monta rutas de supervisión aunque escriba el hash",
    async (rol) => {
      window.history.replaceState({}, "", "/#revision/" + idNoticiaPrueba);
      fetchPrueba.mockResolvedValue(
        respuesta({ autenticado: true, nombre: "Prueba", rol }),
      );
      render(<App />);
      await screen.findByRole("heading", { name: "Acceso restringido" });
      expect(
        fetchPrueba.mock.calls.some(([u]) =>
          String(u).includes("supervision/"),
        ),
      ).toBe(false);
      expect(
        screen.queryByRole("link", { name: "Bandeja de revisión" }),
      ).not.toBeInTheDocument();
    },
  );
  it("consulta pendientes, aplica filtros y reinicia la página", async () => {
    fetchPrueba.mockImplementation(async (url) =>
      respuesta(catalogoPrueba(String(url)) ?? pagina(1, 12)),
    );
    render(
      <BandejaRevision
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    await screen.findByText("Ana Editora");
    expect(
      fetchPrueba.mock.calls.some(([u]) =>
        String(u).includes("estado_trabajo=todos&pagina=1&limite=5"),
      ),
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await waitFor(() =>
      expect(
        fetchPrueba.mock.calls.some(([u]) => String(u).includes("pagina=2")),
      ).toBe(true),
    );
    fireEvent.change(screen.getByLabelText("Buscar por título"), {
      target: { value: "  feria  " },
    });
    fireEvent.change(screen.getByLabelText("Estado de trabajo"), {
      target: { value: "devuelta" },
    });
    fireEvent.change(screen.getByLabelText("Estado de publicación"), {
      target: { value: "publicada" },
    });
    fireEvent.change(screen.getByLabelText("Sección"), {
      target: { value: "s1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() =>
      expect(
        fetchPrueba.mock.calls.some(([u]) =>
          String(u).includes(
            "estado_trabajo=devuelta&pagina=1&limite=5&buscar=feria&estado_publicacion=publicada&id_seccion=s1",
          ),
        ),
      ).toBe(true),
    );
  });
  it("muestra vacíos y reintenta fallos de conexión", async () => {
    fetchPrueba.mockRejectedValue(new Error("Sin red"));
    render(
      <BandejaRevision
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    await screen.findByRole("alert");
    fetchPrueba.mockImplementation(async (url) =>
      respuesta(catalogoPrueba(String(url)) ?? pagina(1, 0)),
    );
    fireEvent.click(screen.getByRole("button", { name: "Volver a intentar" }));
    expect(
      await screen.findByRole("heading", {
        name: "No hay temas para estos filtros",
      }),
    ).toBeInTheDocument();
  });
  it.each([401, 403])(
    "comprueba el acceso si la bandeja recibe %s",
    async (status) => {
      fetchPrueba.mockResolvedValue(respuesta({}, status));
      render(
        <BandejaRevision
          actividad={actividad}
          accesoRechazado={accesoRechazado}
        />,
      );
      await waitFor(() => expect(accesoRechazado).toHaveBeenCalled());
    },
  );
});
describe("Consulta y decisiones", () => {
  it.each(["inmediata", "programada"])(
    "ofrece una sola aprobación según la propuesta %s y muestra vista previa",
    async (modalidad) => {
      const n = pendiente();
      n.versiones[0].modalidad_propuesta = modalidad as
        "inmediata" | "programada";
      n.versiones[0].publicacion_propuesta_en = "2030-01-01T15:00:00Z";
      fetchPrueba.mockImplementation(async (url) =>
        respuesta(catalogoPrueba(String(url)) ?? n),
      );
      render(
        <RevisionNoticia
          id={idNoticiaPrueba}
          actividad={actividad}
          accesoRechazado={accesoRechazado}
          cambios={cambios}
        />,
      );
      await screen.findByRole("heading", {
        name: "Feria comunitaria",
        level: 2,
      });
      expect(screen.getByText("Contenido guardado.")).toBeInTheDocument();
      expect(
        screen.getByRole("button", {
          name:
            modalidad === "programada"
              ? "Confirmar programación"
              : "Aprobar y publicar",
        }),
      ).toBeEnabled();
      expect(
        screen.queryByRole("button", {
          name:
            modalidad === "programada"
              ? "Aprobar y publicar"
              : "Confirmar programación",
        }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByLabelText("Cuerpo de la noticia"),
      ).not.toBeInTheDocument();
    },
  );
  it.each(["devuelta", "cerrada", "borrador"])(
    "no ofrece decisiones sobre la versión %s",
    async (estado) => {
      const n = pendiente();
      n.versiones[0].estado_trabajo = estado;
      fetchPrueba.mockImplementation(async (u) =>
        respuesta(catalogoPrueba(String(u)) ?? n),
      );
      render(
        <RevisionNoticia
          id={idNoticiaPrueba}
          actividad={actividad}
          accesoRechazado={accesoRechazado}
          cambios={cambios}
        />,
      );
      await screen.findByRole("heading", { name: "Decisión editorial" });
      expect(
        screen.queryByRole("button", { name: "Devolver con observaciones" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Aprobar y publicar" }),
      ).not.toBeInTheDocument();
    },
  );
  it("requiere observaciones y envía su texto recortado con la versión actual", async () => {
    abrirDecision("devolver");
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar devolución" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Escribe las observaciones",
    );
    expect(fetchPrueba).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Observaciones para el Editor/), {
      target: { value: "  Aclarar las fuentes.  " },
    });
    fetchPrueba.mockResolvedValue(respuesta(pendiente()));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar devolución" }),
    );
    await waitFor(() => expect(completada).toHaveBeenCalled());
    expect(fetchPrueba).toHaveBeenCalledWith(
      ruta() + "/devolver",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          id_version_noticia: pendiente().versiones[0].id_version_noticia,
          observaciones: "Aclarar las fuentes.",
        }),
      }),
    );
  });
  it("confirma publicación inmediata sin horario propuesto, cookies propias y sin enviar texto", async () => {
    abrirDecision();
    fetchPrueba.mockResolvedValue(respuesta(pendiente()));
    fireEvent.click(screen.getByRole("button", { name: "Publicar ahora" }));
    await waitFor(() =>
      expect(completada).toHaveBeenCalledWith(
        expect.stringContaining("aprobada y publicada"),
      ),
    );
    expect(fetchPrueba).toHaveBeenCalledWith(
      ruta() + "/aprobar",
      expect.objectContaining({ method: "POST", credentials: "same-origin" }),
    );
    expect(JSON.parse(String(fetchPrueba.mock.calls[0][1]?.body))).toEqual({
      id_version_noticia: pendiente().versiones[0].id_version_noticia,
      modalidad_autorizada: "inmediata",
      publicacion_autorizada_en: null,
      retiro_autorizado_en: null,
      destacar: false,
    });
  });
  it("autoriza fechas de Perú, retiro y posición de destacado", async () => {
    const n = pendiente();
    n.versiones[0].modalidad_propuesta = "programada";
    abrirDecision("aprobar", n);
    fireEvent.change(
      screen.getByLabelText(/Fecha y hora de publicación autorizada/),
      { target: { value: "2030-01-01T10:30" } },
    );
    fireEvent.change(screen.getByLabelText(/Retiro automático autorizado/), {
      target: { value: "2030-01-02T11:00" },
    });
    fireEvent.click(screen.getByLabelText("Destacar en portada"));
    fireEvent.change(screen.getByLabelText(/Posición de destacado/), {
      target: { value: "2" },
    });
    fetchPrueba.mockResolvedValue(respuesta(n));
    fireEvent.click(
      screen.getByRole("button", { name: "Autorizar programación" }),
    );
    await waitFor(() =>
      expect(completada).toHaveBeenCalledWith(
        expect.stringContaining("Programación autorizada"),
      ),
    );
    expect(
      JSON.parse(String(fetchPrueba.mock.calls[0][1]?.body)),
    ).toMatchObject({
      modalidad_autorizada: "programada",
      publicacion_autorizada_en: "2030-01-01T15:30:00.000Z",
      retiro_autorizado_en: "2030-01-02T16:00:00.000Z",
      destacar: true,
      posicion_destacado: 2,
    });
  });
  it("conserva segundos y milisegundos de los horarios propuestos sin cambios", async () => {
    const n = pendiente();
    Object.assign(n.versiones[0], {
      modalidad_propuesta: "programada",
      publicacion_propuesta_en: "2030-01-01T15:00:12.123Z",
      retiro_propuesto_en: "2030-01-02T16:00:45.456Z",
    });
    abrirDecision("aprobar", n);
    fetchPrueba.mockResolvedValue(respuesta(n));
    fireEvent.click(
      screen.getByRole("button", { name: "Autorizar programación" }),
    );
    await waitFor(() => expect(completada).toHaveBeenCalled());
    expect(
      JSON.parse(String(fetchPrueba.mock.calls[0][1]?.body)),
    ).toMatchObject({
      publicacion_autorizada_en: "2030-01-01T15:00:12.123Z",
      retiro_autorizado_en: "2030-01-02T16:00:45.456Z",
    });
  });
  it("rechaza horario vencido hasta resolverlo explícitamente", async () => {
    const n = pendiente();
    Object.assign(n.versiones[0], {
      modalidad_propuesta: "programada",
      publicacion_propuesta_en: "2020-01-01T15:00:00Z",
    });
    abrirDecision("aprobar", n);
    fireEvent.click(
      screen.getByRole("button", { name: "Autorizar programación" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("futuras");
    expect(fetchPrueba).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Modalidad autorizada"), {
      target: { value: "inmediata" },
    });
    fetchPrueba.mockResolvedValue(respuesta(n));
    fireEvent.click(screen.getByRole("button", { name: "Publicar ahora" }));
    await waitFor(() => expect(completada).toHaveBeenCalled());
    expect(
      JSON.parse(String(fetchPrueba.mock.calls[0][1]?.body))
        .publicacion_autorizada_en,
    ).toBeNull();
  });
  it("exige un retiro posterior y una posición si se destaca", async () => {
    abrirDecision();
    fireEvent.change(screen.getByLabelText(/Retiro automático autorizado/), {
      target: { value: "2020-01-01T10:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Publicar ahora" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "retiro debe ser futuro",
    );
    fireEvent.change(screen.getByLabelText(/Retiro automático autorizado/), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByLabelText("Destacar en portada"));
    fireEvent.click(screen.getByRole("button", { name: "Publicar ahora" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Elige una posición",
    );
    expect(fetchPrueba).not.toHaveBeenCalled();
  });
  it("permite corregir una posición ocupada sin perder los datos", async () => {
    abrirDecision();
    fireEvent.click(screen.getByLabelText("Destacar en portada"));
    fireEvent.change(screen.getByLabelText(/Posición de destacado/), {
      target: { value: "1" },
    });
    fetchPrueba.mockResolvedValueOnce(
      respuesta(
        {
          message:
            "La posición de destacado ya está ocupada. Elige otra posición.",
        },
        409,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Publicar ahora" }));
    await screen.findByRole("alert");
    expect(
      screen.getByRole("button", { name: "Publicar ahora" }),
    ).toBeEnabled();
    fireEvent.change(screen.getByLabelText(/Posición de destacado/), {
      target: { value: "2" },
    });
    fetchPrueba.mockResolvedValueOnce(respuesta(pendiente()));
    fireEvent.click(screen.getByRole("button", { name: "Publicar ahora" }));
    await waitFor(() => expect(completada).toHaveBeenCalled());
  });
  it("un conflicto de versión bloquea el reintento y permite consultar de nuevo", async () => {
    abrirDecision();
    fetchPrueba.mockResolvedValue(
      respuesta({ message: "La noticia cambió durante la comprobación." }, 409),
    );
    fireEvent.click(screen.getByRole("button", { name: "Publicar ahora" }));
    await screen.findByRole("alert");
    expect(
      screen.getByRole("button", { name: "Publicar ahora" }),
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Volver a consultar la noticia" }),
    );
    expect(recargar).toHaveBeenCalled();
  });
  it("muestra los requisitos del backend y conserva la decisión al fallar la red", async () => {
    abrirDecision("devolver");
    fireEvent.change(screen.getByLabelText(/Observaciones para el Editor/), {
      target: { value: "Revisar fuentes" },
    });
    fetchPrueba.mockResolvedValueOnce(
      respuesta(
        {
          message: "No se puede devolver.",
          errores: [
            {
              campo: "observaciones",
              codigo: "INVALIDA",
              mensaje: "Observación no válida.",
            },
          ],
        },
        400,
      ),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar devolución" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Observación no válida.",
    );
    fetchPrueba.mockRejectedValueOnce(new Error("Sin red"));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar devolución" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "No se pudo conectar",
      ),
    );
    expect(screen.getByLabelText(/Observaciones para el Editor/)).toHaveValue(
      "Revisar fuentes",
    );
  });
  it.each([401, 403])(
    "comprueba acceso cuando la decisión recibe %s",
    async (codigo) => {
      abrirDecision();
      fetchPrueba.mockResolvedValue(respuesta({}, codigo));
      fireEvent.click(screen.getByRole("button", { name: "Publicar ahora" }));
      await waitFor(() => expect(accesoRechazado).toHaveBeenCalled());
    },
  );
  it("evita envíos duplicados y cierre mientras registra la decisión", async () => {
    let resolver: (r: Response) => void = () => {};
    fetchPrueba.mockReturnValue(
      new Promise((r) => {
        resolver = r;
      }),
    );
    abrirDecision();
    fireEvent.click(screen.getByRole("button", { name: "Publicar ahora" }));
    expect(
      screen.getByRole("button", { name: "Registrando decisión…" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Registrando decisión…" }),
    );
    expect(fetchPrueba).toHaveBeenCalledTimes(1);
    await act(async () => resolver(respuesta(pendiente())));
    expect(completada).toHaveBeenCalled();
  });
  it("cancelar no llama a la API y pregunta antes de perder observaciones", () => {
    abrirDecision("devolver");
    fireEvent.change(screen.getByLabelText(/Observaciones para el Editor/), {
      target: { value: "Texto sin enviar" },
    });
    vi.mocked(window.confirm).mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(cerrar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Descartar y cerrar" }));
    expect(cerrar).toHaveBeenCalled();
    expect(fetchPrueba).not.toHaveBeenCalled();
  });
  it("abre la ayuda como ventana sin enviar la decisión", () => {
    abrirDecision();
    fireEvent.click(
      screen.getByRole("button", { name: "Cómo aprobar y publicar una noticia" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Cómo aprobar y publicar una noticia" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
    expect(fetchPrueba).not.toHaveBeenCalled();
  });
});
describe("Observaciones para el Editor", () => {
  it("muestra observaciones de la última devolución y conserva la edición y el reenvío", async () => {
    const n = pendiente();
    n.versiones[0].estado_trabajo = "devuelta";
    n.versiones[0].revisiones = [
      {
        decision: "devuelta",
        observaciones: "Aclarar las fuentes.\nAmpliar la fecha del evento.",
        decidida_en: "2026-11-26T16:00:00Z",
        supervisor: { nombre_usuario: "Sofía Supervisora" },
      },
    ];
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
    const observaciones = await screen.findByRole("region", {
      name: "Observaciones del Supervisor",
    });
    expect(
      within(observaciones).getByText(/Aclarar las fuentes/),
    ).toBeInTheDocument();
    expect(
      within(observaciones).getByText(/Sofía Supervisora/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Título")).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Reenviar a revisión" }),
    ).toBeEnabled();
  });
});

describe("Resumen y ayuda contextual de supervisión", () => {
  it("muestra totales completos y aplica la vista seleccionada sin contarlos desde las filas", async () => {
    fetchPrueba.mockImplementation(async (url) =>
      respuesta(
        catalogoPrueba(String(url)) ?? {
          ...pagina(),
          resumen: {
            pendientes: 12,
            programada: 4,
            publicada: 8,
            despublicada: 2,
            expirada: 3,
          },
        },
      ),
    );
    render(
      <BandejaRevision
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    await screen.findByText("Ana Editora");
    const tarjetas = screen.getByRole("navigation", {
      name: "Vistas rápidas de revisión",
    });
    expect(within(tarjetas).getByText("12")).toBeInTheDocument();
    const programadas = within(tarjetas).getByRole("button", {
      name: /Programadas/,
    });
    fireEvent.click(programadas);
    await waitFor(() =>
      expect(
        fetchPrueba.mock.calls.some(
          ([u]) =>
            String(u).includes("estado_trabajo=todos") &&
            String(u).includes("estado_publicacion=programada"),
        ),
      ).toBe(true),
    );
    await screen.findByText("Ana Editora");
    expect(within(tarjetas).getByText("12")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: "¿Qué significa cada estado en la bandeja de revisión?",
      }),
    );
    const ayuda = screen.getByRole("dialog", {
      name: "¿Qué significa cada estado en la bandeja de revisión?",
    });
    expect(
      within(ayuda).getByText(/Envío que puedes aprobar o devolver/),
    ).toBeInTheDocument();
    fireEvent.click(within(ayuda).getByRole("button", { name: "Entendido" }));
    expect(ayuda).not.toHaveAttribute("open");
  });
});
it("limpiar filtros consulta todos los estados sin búsqueda", async () => {
  fetchPrueba.mockImplementation(async (url) =>
    respuesta(catalogoPrueba(String(url)) ?? pagina()),
  );
  render(
    <BandejaRevision actividad={actividad} accesoRechazado={accesoRechazado} />,
  );
  await screen.findByText("Ana Editora");
  fireEvent.change(screen.getByLabelText("Buscar por título"), {
    target: { value: "feria" },
  });
  fireEvent.change(screen.getByLabelText("Estado de publicación"), {
    target: { value: "publicada" },
  });
  fireEvent.change(screen.getByLabelText("Sección"), {
    target: { value: "s1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
  expect(screen.getByLabelText("Estado de trabajo")).toHaveValue("todos");
  expect(screen.getByLabelText("Buscar por título")).toHaveValue("");
  expect(screen.getByLabelText("Estado de publicación")).toHaveValue("");
  expect(screen.getByLabelText("Sección")).toHaveValue("");
  await waitFor(() =>
    expect(
      fetchPrueba.mock.calls.some(([u]) =>
        String(u).endsWith(
          "supervision/noticias?estado_trabajo=todos&pagina=1&limite=5",
        ),
      ),
    ).toBe(true),
  );
});
it("conserva la tabla y los totales mientras actualiza la bandeja", async () => {
  fetchPrueba.mockImplementation(async (url) =>
    respuesta(catalogoPrueba(String(url)) ?? pagina()),
  );
  render(
    <BandejaRevision actividad={actividad} accesoRechazado={accesoRechazado} />,
  );
  await screen.findByText("Ana Editora");
  let completar!: (r: Response) => void;
  fetchPrueba.mockImplementation((url) => {
    const catalogo = catalogoPrueba(String(url));
    return catalogo
      ? Promise.resolve(respuesta(catalogo))
      : new Promise<Response>((resolver) => {
          completar = resolver;
        });
  });
  fireEvent.click(screen.getByRole("button", { name: "Actualizar bandeja" }));
  expect(screen.getByText("Ana Editora")).toBeInTheDocument();
  expect(screen.queryByText("Actualizando bandeja…")).not.toBeInTheDocument();
  expect(screen.getByRole("table")).toBeInTheDocument();
  await act(async () => completar(respuesta(pagina(1, 0))));
  await screen.findByText("No hay temas para estos filtros");
  expect(screen.queryByText("Ana Editora")).not.toBeInTheDocument();
});
