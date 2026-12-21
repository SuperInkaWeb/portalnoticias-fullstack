import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RetirarNoticia } from "./RetirarNoticia";
import { RevisionNoticia } from "./RevisionNoticia";
import { EstadoPublicacion } from "../editorial/EstadoPublicacion";
import { HistorialNoticia } from "../editorial/HistorialNoticia";
import {
  noticiaPrueba,
  catalogoPrueba,
  respuestaEditorial as respuesta,
} from "../editorial/fixtures-editoriales";
import type { NoticiaSupervision } from "./modelos";
const fetchPrueba = vi.fn<typeof fetch>();
const actividad = vi.fn(),
  accesoRechazado = vi.fn(),
  cambios = vi.fn(),
  cerrar = vi.fn(),
  completada = vi.fn(),
  recargar = vi.fn();
function publicada(): NoticiaSupervision {
  const n = noticiaPrueba();
  return {
    ...n,
    slug: "feria-comunitaria",
    estado_publicacion: "publicada",
    id_version_publica: n.versiones[0].id_version_noticia,
    publicada_en: "2026-11-30T15:30:00Z",
    versiones: [{ ...n.versiones[0], estado_trabajo: "cerrada" }],
    revisiones: [],
  };
}
beforeEach(() => {
  [
    fetchPrueba,
    actividad,
    accesoRechazado,
    cambios,
    cerrar,
    completada,
    recargar,
  ].forEach((f) => f.mockReset());
  vi.stubGlobal("fetch", fetchPrueba);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  for (const [metodo, accion] of [
    ["showModal", "setAttribute"],
    ["close", "removeAttribute"],
  ] as const) {
    Object.defineProperty(HTMLDialogElement.prototype, metodo, {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        if (accion === "setAttribute") this.setAttribute("open", "");
        else this.removeAttribute("open");
      },
    });
  }
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function abrirRetiro() {
  render(
    <RetirarNoticia
      noticia={publicada()}
      actividad={actividad}
      accesoRechazado={accesoRechazado}
      cambios={cambios}
      cerrar={cerrar}
      completada={completada}
      recargar={recargar}
    />,
  );
}
function motivo(texto = "  Retiro acordado con el equipo.  ") {
  fireEvent.change(screen.getByRole("textbox", { name: /Motivo del retiro/ }), {
    target: { value: texto },
  });
}
function abrirRevision(n: NoticiaSupervision) {
  fetchPrueba.mockImplementation(async (url) =>
    respuesta(catalogoPrueba(String(url)) ?? n),
  );
  render(
    <RevisionNoticia
      id={n.id_noticia}
      actividad={actividad}
      accesoRechazado={accesoRechazado}
      cambios={cambios}
    />,
  );
}
describe("Estado público y recuperación", () => {
  it("distingue la versión publicada del borrador y enlaza al sitio público", () => {
    const n = publicada();
    n.versiones[0].estado_trabajo = "borrador";
    render(<EstadoPublicacion noticia={n} />);
    expect(
      screen.getByText(/borradores y las correcciones pendientes/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Ver noticia pública/ }),
    ).toHaveAttribute("href", "/#publico/noticia/feria-comunitaria");
    expect(screen.getByText(/Publicación efectiva:/)).toBeInTheDocument();
  });
  it("oculta el enlace público si la vigencia terminó aunque el ciclo todavía no registró la caducidad", () => {
    render(
      <EstadoPublicacion
        noticia={{
          ...publicada(),
          retiro_programado_en: "2020-01-01T15:00:00Z",
        }}
      />,
    );
    expect(screen.getByText(/la API pública ya oculta/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
  it.each(["expirada", "despublicada"])(
    "conserva la explicación de %s sin enlace de lectura pública",
    (estado) => {
      render(
        <EstadoPublicacion
          noticia={{ ...publicada(), estado_publicacion: estado }}
        />,
      );
      expect(screen.getByText(/conserva internamente/)).toBeInTheDocument();
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
    },
  );
  it("consulta la programación real y permite actualizar de pendiente a publicada", async () => {
    const n = {
      ...publicada(),
      estado_publicacion: "programada",
      id_version_publica: null,
      programaciones: [
        {
          id_programacion_publicacion: "p1",
          id_version_noticia: "v1",
          estado: "pendiente",
          publicacion_autorizada_en: "2030-01-01T15:30:00Z",
          retiro_autorizado_en: null,
          ejecutada_en: null,
          cerrada_en: null,
        },
      ],
    };
    abrirRevision(n);
    await screen.findByRole("heading", {
      name: "Programación · Pendiente de ejecución",
    });
    expect(
      screen.queryByRole("button", { name: "Retirar del sitio público" }),
    ).not.toBeInTheDocument();
    fetchPrueba.mockImplementation(async (url) =>
      respuesta(catalogoPrueba(String(url)) ?? publicada()),
    );
    fireEvent.click(screen.getByRole("button", { name: "Actualizar estado" }));
    expect(
      await screen.findByRole("button", { name: "Retirar del sitio público" }),
    ).toBeInTheDocument();
  });
  it("retira desde el detalle y muestra el estado devuelto por el servidor", async () => {
    let n = publicada();
    fetchPrueba.mockImplementation(async (url, opciones) => {
      if (opciones?.method === "POST")
        n = { ...n, estado_publicacion: "despublicada" };
      return respuesta(catalogoPrueba(String(url)) ?? n);
    });
    render(
      <RevisionNoticia
        id={n.id_noticia}
        actividad={actividad}
        accesoRechazado={accesoRechazado}
        cambios={cambios}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Retirar del sitio público" }),
    );
    motivo();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar retiro" }));
    expect(
      await screen.findByRole("heading", {
        name: "Estado de publicación · Despublicada",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Retirar del sitio público" }),
    ).not.toBeInTheDocument();
  });
});
describe("Retiro con responsabilidad del Supervisor", () => {
  it("exige motivo antes de enviar y conserva los datos de la versión revisada", async () => {
    abrirRetiro();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar retiro" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Indica el motivo",
    );
    expect(fetchPrueba).not.toHaveBeenCalled();
    fetchPrueba.mockResolvedValue(respuesta({}));
    motivo();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar retiro" }));
    await waitFor(() => expect(completada).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchPrueba.mock.calls[0][1]?.body))).toEqual({
      id_version_publica: publicada().id_version_publica,
      motivo: "Retiro acordado con el equipo.",
    });
  });
  it("conserva el motivo tras un fallo de conexión para reintentar", async () => {
    fetchPrueba.mockRejectedValueOnce(new Error("Sin conexión"));
    abrirRetiro();
    motivo("Motivo conservado");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar retiro" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("textbox")).toHaveValue("Motivo conservado");
    fetchPrueba.mockResolvedValue(respuesta({}));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar retiro" }));
    await waitFor(() => expect(completada).toHaveBeenCalledOnce());
  });
  it("un conflicto exige actualizar y permite conservar el motivo si se cancela la recarga", async () => {
    fetchPrueba.mockResolvedValue(
      respuesta({ message: "La versión pública cambió." }, 409),
    );
    abrirRetiro();
    motivo();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar retiro" }));
    await screen.findByRole("alert");
    expect(
      screen.queryByRole("button", { name: "Confirmar retiro" }),
    ).not.toBeInTheDocument();
    vi.mocked(window.confirm).mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Actualizar noticia" }));
    expect(recargar).not.toHaveBeenCalled();
  });
  it.each([401, 403])(
    "comprueba de nuevo el acceso si el retiro devuelve %s",
    async (codigo) => {
      fetchPrueba.mockResolvedValue(respuesta({}, codigo));
      abrirRetiro();
      motivo();
      fireEvent.click(screen.getByRole("button", { name: "Confirmar retiro" }));
      await waitFor(() => expect(accesoRechazado).toHaveBeenCalledOnce());
      expect(completada).not.toHaveBeenCalled();
    },
  );
  it("confirma antes de descartar un motivo y muestra ayuda dentro de una ventana", () => {
    abrirRetiro();
    motivo();
    vi.mocked(window.confirm).mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(cerrar).not.toHaveBeenCalled();
    expect(cambios).toHaveBeenLastCalledWith(true);
    fireEvent.click(
      screen.getByRole("button", { name: "Cómo retirar una publicación" }),
    );
    expect(
      within(
        screen.getByRole("dialog", { name: "Cómo retirar una publicación" }),
      ).getByText(/se cancelan las programaciones pendientes/),
    ).toBeInTheDocument();
  });
  it("impide duplicar el envío mientras el servidor responde", async () => {
    let terminar!: (r: Response) => void;
    fetchPrueba.mockImplementation(
      () =>
        new Promise((resolve) => {
          terminar = resolve;
        }),
    );
    abrirRetiro();
    motivo();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar retiro" }));
    expect(screen.getByRole("button", { name: "Retirando…" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retirando…" }));
    expect(fetchPrueba).toHaveBeenCalledOnce();
    terminar(respuesta({}));
    await waitFor(() => expect(completada).toHaveBeenCalledOnce());
  });
});
it("presenta caducidad automática y retiro manual con actor, motivo y transición", async () => {
  fetchPrueba.mockResolvedValue(
    respuesta({
      pagina: 1,
      total: 2,
      total_paginas: 1,
      elementos: [
        {
          id_evento_historial: "e1",
          accion: "noticia_expirada",
          origen: "sistema",
          actor: null,
          ocurrido_en: "2026-11-30T16:00:00Z",
          motivo: "Fin de vigencia",
          detalle: {
            estado_publicacion_anterior: "publicada",
            estado_publicacion_nuevo: "expirada",
          },
        },
        {
          id_evento_historial: "e2",
          accion: "noticia_despublicada",
          origen: "usuario",
          actor: { nombre_usuario: "Sofía Supervisora" },
          ocurrido_en: "2026-11-30T16:01:00Z",
          motivo: "Retiro acordado",
          detalle: {
            estado_publicacion_anterior: "publicada",
            estado_publicacion_nuevo: "despublicada",
          },
        },
      ],
    }),
  );
  render(
    <HistorialNoticia
      id="n1"
      supervision
      revision={0}
      actividad={actividad}
      accesoRechazado={accesoRechazado}
    />,
  );
  fireEvent.click(screen.getByText("Historial de la noticia"));
  await screen.findByRole("heading", {
    name: "Noticia retirada por fin de vigencia",
  });
  expect(screen.getByText("Publicada → Expirada")).toBeInTheDocument();
  expect(screen.getByText(/Sistema/)).toBeInTheDocument();
  const evento = screen
    .getByRole("heading", { name: "Noticia retirada por el Supervisor" })
    .closest("li")!;
  expect(within(evento).getByText(/Sofía Supervisora/)).toBeInTheDocument();
  expect(
    within(evento).getByText("Motivo: Retiro acordado"),
  ).toBeInTheDocument();
});

it("el cierre del retiro permite descartar el motivo dentro del modal", () => {
  abrirRetiro();
  motivo();
  fireEvent.click(screen.getByRole("button", { name: "Cerrar retiro" }));
  expect(cerrar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
  expect(
    screen.queryByRole("button", { name: "Descartar y cerrar" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cerrar retiro" }));
  fireEvent.click(screen.getByRole("button", { name: "Descartar y cerrar" }));
  expect(cerrar).toHaveBeenCalledOnce();
  expect(fetchPrueba).not.toHaveBeenCalled();
});
