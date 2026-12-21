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
  await screen.findByRole("heading", { name: "Destacadas" });
  const destacados = within(
    screen.getByRole("region", { name: "Destacadas" }),
  ).getAllByRole("article");
  expect(within(destacados[0]).getByRole("heading")).toHaveTextContent(
    "Noticia principal",
  );
  expect(destacados[0]).not.toHaveClass("tarjeta-portada-compacta");
  const secundarias = within(screen.getByRole("region", { name: "Más destacados" }));
  expect(secundarias.getByRole("article")).toHaveClass("tarjeta-portada-compacta");
  expect(within(secundarias.getByRole("article")).getAllByRole("link")).toHaveLength(1);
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
it("evita repetir la última tarjeta de Más destacados al inicio de su sección", async () => {
  const ultimaDestacada = n("ultima-destacada");
  peticion.mockResolvedValue(respuesta({
    destacados: [
      { ...n("principal"), posicion: 1 },
      { ...n("segunda-destacada"), posicion: 2 },
      { ...ultimaDestacada, posicion: 3 },
    ],
    secciones: [{
      id_seccion: "s1",
      nombre_seccion: "Cultura",
      noticias: [ultimaDestacada, n("primera-de-cultura"), n("segunda-de-cultura")],
    }],
  }));
  render(<PortadaInicio />);
  const masDestacados = within(await screen.findByRole("region", { name: "Más destacados" }));
  expect(masDestacados.getAllByRole("heading", { level: 3 }).map(h => h.textContent)).toEqual([
    "Noticia segunda-destacada", "Noticia ultima-destacada",
  ]);
  expect(masDestacados.getByRole("link", { name: "Ver todas" })).toHaveAttribute("href", "#publico");
  const cultura = within(screen.getByRole("region", { name: "Cultura" }));
  expect(cultura.getAllByRole("heading", { level: 3 }).map(h => h.textContent)).toEqual([
    "Noticia primera-de-cultura", "Noticia segunda-de-cultura",
  ]);
  expect(cultura.getByRole("link", { name: "Ver sección" })).toHaveAttribute(
    "href", "#publico?pagina=1&limite=10&id_seccion=s1",
  );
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

it("conserva el orden de las últimas y los enlaces de sección sin repetir sus tarjetas", async () => {
  const conFecha = (id: string, dia: string) => ({ ...n(id), publicada_en: `2026-12-${dia}T15:00:00Z` });
  peticion.mockResolvedValue(respuesta({
    destacados: [{ ...n("principal"), posicion: 1 }],
    secciones: [
      { id_seccion: "s1", nombre_seccion: "Cultura", noticias: [conFecha("cuarta", "07"), conFecha("primera", "10"), conFecha("quinta", "06")] },
      { id_seccion: "s2", nombre_seccion: "Deportes", noticias: [conFecha("tercera", "08"), conFecha("segunda", "09")] },
    ],
  }));
  render(<PortadaInicio />);
  const ultimas = within(await screen.findByRole("region", { name: "Últimas noticias" }));
  expect(ultimas.getAllByRole("heading", { level: 3 }).map(h => h.textContent)).toEqual([
    "Noticia primera", "Noticia segunda", "Noticia tercera",
  ]);
  const cultura = within(screen.getByRole("region", { name: "Cultura" }));
  expect(cultura.getAllByRole("heading", { level: 3 }).map(h => h.textContent)).toEqual([
    "Noticia cuarta", "Noticia quinta",
  ]);
  const deportes = within(screen.getByRole("region", { name: "Deportes" }));
  expect(deportes.queryByRole("article")).not.toBeInTheDocument();
  expect(deportes.getByRole("link", { name: "Ver sección" })).toHaveAttribute(
    "href", "#publico?pagina=1&limite=10&id_seccion=s2",
  );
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

it("retira la portada rota y conserva un único enlace en la tarjeta principal", async () => {
  peticion.mockResolvedValue(respuesta({
    destacados: [{ ...n("foto"), posicion: 1, portada: { url: "/api/publico/imagenes/4bbcdb7f-fb38-4bc0-a96f-7cc39f68766e", texto_alternativo: "Imagen de prueba" } }],
    secciones: [],
  }));
  render(<PortadaInicio />);
  const imagen = await screen.findByRole("img", { name: "Imagen de prueba" });
  fireEvent.error(imagen);
  const tarjeta = screen.getByRole("article");
  expect(tarjeta).toHaveClass("tarjeta-sin-foto");
  expect(within(tarjeta).queryByRole("img")).not.toBeInTheDocument();
  expect(within(tarjeta).getAllByRole("link")).toHaveLength(1);
});
