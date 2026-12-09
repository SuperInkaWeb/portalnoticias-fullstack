import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PortadaInicio } from "./PortadaInicio";
import type { NoticiaPublica } from "./api-publica";
const peticion = vi.fn<typeof fetch>();
const n = (id: string): NoticiaPublica => ({
  id_noticia: id,
  slug: "noticia-" + id,
  titulo: "Noticia " + id,
  antetitulo: null,
  resumen_breve: "Resumen para lectores",
  publicada_en: "2026-12-01T15:00:00Z",
  formato: "nota",
  seccion: { id_seccion: "s1", nombre_seccion: "Cultura" },
  categoria: null,
  autores: [{ nombre_publico_autor: "María", posicion: 1 }],
  mostrar_portada_en_tarjeta: true,
  portada: null,
});
const respuesta = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
beforeEach(() => {
  peticion.mockReset();
  vi.stubGlobal("fetch", peticion);
});
afterEach(() => vi.unstubAllGlobals());
it("muestra destacados en el orden autorizado y bloques enlazados a su sección", async () => {
  peticion.mockResolvedValue(
    respuesta({
      destacados: [
        { ...n("principal"), posicion: 1 },
        { ...n("secundaria"), posicion: 2 },
      ],
      secciones: [
        {
          id_seccion: "s1",
          nombre_seccion: "Cultura",
          noticias: [n("cultura")],
        },
      ],
    }),
  );
  render(<PortadaInicio />);
  await screen.findByRole("heading", { name: "En portada" });
  const destacados = within(
    screen.getByRole("region", { name: "En portada" }),
  ).getAllByRole("article");
  expect(within(destacados[0]).getByRole("heading")).toHaveTextContent(
    "Noticia principal",
  );
  expect(screen.getByRole("link", { name: "Ver sección" })).toHaveAttribute(
    "href",
    "#publico?pagina=1&limite=10&id_seccion=s1",
  );
  expect(screen.getByRole("link", { name: "Noticia cultura" })).toHaveAttribute(
    "href",
    "#publico/noticia/noticia-cultura?pagina=1&limite=10&id_seccion=s1",
  );
  expect(peticion.mock.calls[0][1]?.credentials).toBe("omit");
});
it("omite bloques vacíos sin simular noticias", async () => {
  peticion.mockResolvedValue(respuesta({ destacados: [], secciones: [] }));
  render(<PortadaInicio />);
  await screen.findByRole("status");
  await vi.waitFor(() =>
    expect(screen.queryByRole("status")).not.toBeInTheDocument(),
  );
  expect(screen.queryByRole("article")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading")).not.toBeInTheDocument();
});
it("permite reintentar un error de conexión sin pedir inicio de sesión", async () => {
  peticion.mockRejectedValueOnce(new Error("Sin conexión"));
  render(<PortadaInicio />);
  await screen.findByRole("alert");
  peticion.mockResolvedValue(
    respuesta({
      destacados: [{ ...n("recuperada"), posicion: 1 }],
      secciones: [],
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Reintentar portada" }));
  await screen.findByRole("heading", { name: "Noticia recuperada" });
  expect(
    screen.queryByRole("link", { name: /sesión/ }),
  ).not.toBeInTheDocument();
});
it("una respuesta inesperada muestra un error recuperable", async () => {
  peticion.mockResolvedValue(respuesta({}));
  render(<PortadaInicio />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No se pudo cargar la portada",
  );
});
it("respeta ocultar portada y conserva la tarjeta de texto", async () => {
  const noticia = {
    ...n("texto"),
    mostrar_portada_en_tarjeta: false,
    portada: { url: "https://res.cloudinary.com/demo/image/upload/foto.jpg" },
  };
  peticion.mockResolvedValue(
    respuesta({ destacados: [{ ...noticia, posicion: 1 }], secciones: [] }),
  );
  render(<PortadaInicio />);
  await screen.findByRole("heading", { name: "Noticia texto" });
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(screen.getByText("Resumen para lectores")).toBeInTheDocument();
});
