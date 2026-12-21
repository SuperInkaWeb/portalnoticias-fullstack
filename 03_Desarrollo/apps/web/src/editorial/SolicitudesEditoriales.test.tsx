import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SolicitudesEditoriales } from "./SolicitudesEditoriales";

const actividad = vi.fn();
const accesoRechazado = vi.fn();
function abrir(contenedor: HTMLElement) {
  const detalles = contenedor.querySelector("details")!;
  detalles.open = true;
  fireEvent(detalles, new Event("toggle"));
}
afterEach(() => vi.unstubAllGlobals());

it.each([false, true])("mantiene acceso compacto a solicitudes y avisos globales (supervisión %s)", async supervision => {
  const pedir = vi.fn(async (url: string) => Response.json(url.includes("avisos-editoriales")
    ? [{ id_notificacion: "a1", mensaje: "Aviso personal de prueba", creada_en: "2030-01-01T05:00:00Z" }]
    : { elementos: [], total_paginas: 0 }));
  vi.stubGlobal("fetch", pedir);
  const vista = render(<SolicitudesEditoriales supervision={supervision} actividad={actividad} accesoRechazado={accesoRechazado} />);
  const panel = vista.container.querySelector("details")!;
  expect(panel).toHaveClass("solicitudes-compactas");
  expect(panel.open).toBe(false);
  expect(pedir).not.toHaveBeenCalled();
  abrir(vista.container);
  expect(await screen.findByText(/Aviso personal de prueba/)).toBeVisible();
  expect(screen.getByText("No hay solicitudes pendientes.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Resueltas" }));
  expect(await screen.findByText("No hay solicitudes resueltas.")).toBeVisible();
});

it("envía un cambio de horario con el instante UTC de Lima y muestra la confirmación", async () => {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return Response.json({}, { status: 201 });
    if (url.endsWith("/opciones"))
      return Response.json({ tipos: ["cambio_horario"], programada: true });
    return Response.json({ elementos: [], total_paginas: 0 });
  });
  vi.stubGlobal("fetch", fetchMock);
  abrir(
    render(
      <SolicitudesEditoriales
        id="n1"
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    ).container,
  );
  fireEvent.change(await screen.findByLabelText("Tipo de solicitud"), {
    target: { value: "cambio_horario" },
  });
  fireEvent.change(screen.getByLabelText("Publicación"), {
    target: { value: "2030-01-02T01:30" },
  });
  fireEvent.change(screen.getByLabelText("Motivo de la solicitud"), {
    target: { value: "Cambio editorial" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Enviar solicitud" }));
  expect(
    await screen.findByText("Solicitud enviada al equipo de supervisión."),
  ).toBeVisible();
  const llamada = fetchMock.mock.calls.find(
    ([, init]) => init?.method === "POST",
  );
  expect(llamada?.[0]).toBe("/api/noticias/n1/solicitudes");
  expect(JSON.parse(String(llamada?.[1]?.body))).toEqual({
    tipo: "cambio_horario",
    motivo: "Cambio editorial",
    publicacion_propuesta_en: "2030-01-02T06:30:00.000Z",
    retiro_propuesto_en: null,
  });
});

it("permite rechazar desde la noticia con motivo y recargar tras resolver", async () => {
  const resuelta = vi.fn();
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === "POST"
      ? Response.json({ estado: "rechazada" }, { status: 201 })
      : Response.json({
          elementos: [
            {
              id_solicitud_editorial: "s1",
              id_noticia: "n1",
              tipo: "retiro",
              estado: "pendiente",
              motivo: "Motivo del editor",
              solicitada_en: "2030-01-01T05:00:00Z",
            },
          ],
          total_paginas: 1,
        }),
  );
  vi.stubGlobal("fetch", fetchMock);
  abrir(
    render(
      <SolicitudesEditoriales
        id="n1"
        supervision
        actividad={actividad}
        accesoRechazado={accesoRechazado}
        resuelta={resuelta}
      />,
    ).container,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Resolver solicitud" }),
  );
  expect(
    screen.getByRole("button", { name: "Rechazar solicitud" }),
  ).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Motivo de la decisión"), {
    target: { value: "Todavía está vigente" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Rechazar solicitud" }));
  await waitFor(() => expect(resuelta).toHaveBeenCalledTimes(1));
  const llamada = fetchMock.mock.calls.find(
    ([, init]) => init?.method === "POST",
  );
  expect(llamada?.[0]).toBe("/api/solicitudes-editoriales/s1/resolver");
  expect(JSON.parse(String(llamada?.[1]?.body))).toEqual({
    estado: "rechazada",
    resolucion: "Todavía está vigente",
  });
});
