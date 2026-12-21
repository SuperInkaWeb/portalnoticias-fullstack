import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Portal, ListadoPublico, LecturaPublica } from "./Portal";
import { within } from "@testing-library/react";
import type { DetallePublico, ImagenPublica } from "./api-publica";
const fetchPrueba = vi.fn<typeof fetch>();
const imagen = (n = 1): ImagenPublica => ({
  url: "https://res.cloudinary.com/demo/image/upload/imagen" + n + ".jpg",
  funcion: "galeria",
  orden: n,
  ancho_px: 1200,
  alto_px: 675,
  texto_alternativo: "Imagen " + n,
  credito: "Fotografía de Ana",
  pie: "Pie " + n,
});
const noticia = (): DetallePublico => ({
  id_noticia: "n1",
  slug: "feria-de-la-comunidad",
  publicada_en: "2026-11-28T20:00:00Z",
  titulo: "La feria reúne a la comunidad",
  antetitulo: "Cultura y tradición",
  resumen_breve: "Una jornada para compartir conocimientos.",
  formato: "nota",
  seccion: { id_seccion: "s1", nombre_seccion: "Cultura" },
  categoria: { id_categoria: "c1", nombre_categoria: "Comunidad" },
  autores: [
    {
      nombre_publico_autor: "Ana Torres",
      posicion: 1,
      biografia: "Periodista cultural",
      foto: null,
    },
  ],
  mostrar_portada_en_tarjeta: true,
  portada: null,
  cuerpo_html: "<p>El encuentro se realizó en la plaza.</p>",
  fuentes: "Entrevista a los organizadores.",
  fecha_hecho: null,
  etiquetas: [{ id_etiqueta: "e1", nombre_etiqueta: "Tradición" }],
  imagenes: [],
  video_principal: null,
});
const respuesta = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
function preparar(n = noticia(), total = 1) {
  fetchPrueba.mockImplementation(async (url) => {
    const u = String(url);
    return respuesta(
      u.includes("catalogos/secciones")
        ? [{ id_seccion: "s1", nombre_seccion: "Cultura" }]
        : u.includes("catalogos/categorias")
          ? [
              {
                id_categoria: "c1",
                id_seccion: "s1",
                nombre_categoria: "Comunidad",
              },
            ]
          : u.endsWith("publico/portada")
            ? {
                destacados: total ? [{ ...n, posicion: 1 }] : [],
                secciones: [],
              }
            : u.includes("publico/noticias?")
              ? {
                  pagina: 1,
                  limite: 10,
                  total,
                  total_paginas: Math.ceil(total / 10),
                  elementos: total ? [n] : [],
                }
              : n,
    );
  });
}
beforeEach(() => {
  window.history.replaceState({}, "", "/#publico");
  fetchPrueba.mockReset();
  vi.stubGlobal("fetch", fetchPrueba);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
describe("Portal público sin sesión", () => {
  it("ofrece menú público con Escape y retorno de foco", () => {
    preparar();
    render(<Portal />);
    const disparador = screen.getByRole("button", { name: "Menú" });
    fireEvent.click(disparador);
    const menu = screen.getByRole("navigation", { name: "Menú público" });
    const ingreso = within(menu).getByRole("link", { name: "Ingreso del personal" });
    ingreso.focus();
    fireEvent.keyDown(ingreso, { key: "Escape" });
    expect(disparador).toHaveFocus();
    expect(disparador).toHaveAttribute("aria-expanded", "false");
    expect(menu).not.toBeVisible();
  });
  it("cierra el menú público con Escape después de mover el foco al contenido", () => {
    preparar();
    render(<Portal />);
    const disparador = screen.getByRole("button", { name: "Menú" });
    fireEvent.click(disparador);
    const menu = screen.getByRole("navigation", { name: "Menú público" });
    const contenido = screen.getByRole("main");
    contenido.focus();
    expect(contenido).toHaveFocus();
    fireEvent.keyDown(contenido, { key: "Escape" });
    expect(disparador).toHaveFocus();
    expect(disparador).toHaveAttribute("aria-expanded", "false");
    expect(menu).not.toBeVisible();
  });
  it("abre el sitio público directamente en la raíz sin consultar la sesión", async () => {
    window.history.replaceState({}, "", "/");
    preparar();
    render(<Portal />);
    expect(
      await screen.findByRole("heading", { name: noticia().titulo }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Ingreso del personal/ }),
    ).toHaveAttribute("href", "#personal");
    expect(
      fetchPrueba.mock.calls.some(([u]) => String(u).includes("/auth/")),
    ).toBe(false);
    expect(
      screen.queryByRole("form", { name: "Filtrar noticias públicas" }),
    ).not.toBeInTheDocument();
    expect(
      fetchPrueba.mock.calls.some(([u]) =>
        String(u).includes("publico/noticias?"),
      ),
    ).toBe(false);
  });
  it.each(["/?acceso=denegado#personal", "/?acceso=denegado"])(
    "conserva la explicación de acceso denegado en %s",
    async (direccion) => {
      window.history.replaceState({}, "", direccion);
      render(<Portal />);
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "No se autorizó el acceso",
      );
      expect(
        fetchPrueba.mock.calls.some(([u]) => String(u).includes("/publico/")),
      ).toBe(false);
    },
  );
  it("conserva un borrador sin guardar al cancelar la salida hacia el portal público", async () => {
    window.history.replaceState({}, "", "/#nueva-noticia");
    fetchPrueba.mockResolvedValue(
      respuesta({ autenticado: true, nombre: "Ana", rol: "editor" }),
    );
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<Portal />);
    fireEvent.change(await screen.findByLabelText("Título"), {
      target: { value: "Trabajo sin guardar" },
    });
    await act(async () => {
      window.location.hash = "#publico";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(window.confirm).toHaveBeenCalled();
    expect(screen.getByLabelText("Título")).toHaveValue("Trabajo sin guardar");
    expect(window.location.hash).toBe("#nueva-noticia");
  });
  it("muestra las publicaciones sin consultar sesión ni enviar cookies", async () => {
    preparar();
    render(<Portal />);
    expect(
      await screen.findByRole("heading", {
        name: "La feria reúne a la comunidad",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Ingreso del personal/ }),
    ).toHaveAttribute("href", "#personal");
    expect(
      fetchPrueba.mock.calls.some(([u]) => String(u).includes("/auth/")),
    ).toBe(false);
    expect(fetchPrueba).toHaveBeenCalledWith(
      "/api/publico/noticias?pagina=1&limite=10",
      expect.objectContaining({ credentials: "omit", cache: "no-store" }),
    );
    expect(screen.queryByText("Nueva noticia")).not.toBeInTheDocument();
  });
  it("aplica sección, categoría y formato en la URL y consulta pública", async () => {
    preparar();
    render(<Portal />);
    await screen.findByRole("heading", { name: noticia().titulo });
    fireEvent.change(screen.getByLabelText("Sección"), {
      target: { value: "s1" },
    });
    fireEvent.change(screen.getByLabelText("Categoría"), {
      target: { value: "c1" },
    });
    fireEvent.change(screen.getByLabelText("Formato"), {
      target: { value: "nota" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await act(async () =>
      window.dispatchEvent(new HashChangeEvent("hashchange")),
    );
    await waitFor(() =>
      expect(
        fetchPrueba.mock.calls.some(
          ([u]) =>
            String(u) ===
            "/api/publico/noticias?pagina=1&limite=10&id_seccion=s1&id_categoria=c1&formato=nota",
        ),
      ).toBe(true),
    );
  });
  it("abre el detalle real por slug y permite volver conservando los filtros", async () => {
    window.history.replaceState({}, "", "/#publico?pagina=1&id_seccion=s1");
    preparar();
    render(<Portal />);
    await screen.findByRole("heading", { name: noticia().titulo });
    const enlace = screen.getByRole("link", {
      name: noticia().titulo,
    });
    expect(enlace.getAttribute("href")).toContain(
      "#publico/noticia/feria-de-la-comunidad?pagina=1&limite=10&id_seccion=s1",
    );
    await act(async () => {
      window.location.hash = enlace.getAttribute("href")!;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(
      await screen.findByText("El encuentro se realizó en la plaza."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "← Volver a las noticias" }),
    ).toHaveAttribute("href", "#publico?pagina=1&limite=10&id_seccion=s1");
    expect(
      fetchPrueba.mock.calls.some(
        ([u]) => String(u) === "/api/publico/noticias/feria-de-la-comunidad",
      ),
    ).toBe(true);
  });
  it("mantiene el ingreso del personal disponible con sus rutas existentes", async () => {
    window.history.replaceState({}, "", "/#personal");
    fetchPrueba.mockResolvedValue(respuesta({}, 401));
    render(<Portal />);
    expect(
      await screen.findByRole("link", { name: "Iniciar sesión" }),
    ).toHaveAttribute("href", "/api/auth/login");
    expect(
      screen.getByRole("link", { name: /Portal público/ }),
    ).toHaveAttribute("href", "/");
  });
  it("muestra el listado vacío sin contenido de ejemplo", async () => {
    preparar(noticia(), 0);
    render(<ListadoPublico ruta="#publico" />);
    expect(
      await screen.findByRole("heading", {
        name: "No hay noticias para mostrar",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: noticia().titulo }),
    ).not.toBeInTheDocument();
  });
  it("reintenta errores de conexión sin redirigir al login", async () => {
    fetchPrueba.mockRejectedValue(new Error("Sin red"));
    render(<ListadoPublico ruta="#publico" />);
    await screen.findByRole("alert");
    preparar();
    fireEvent.click(screen.getByRole("button", { name: "Volver a intentar" }));
    expect(
      await screen.findByRole("heading", { name: noticia().titulo }),
    ).toBeInTheDocument();
    expect(
      fetchPrueba.mock.calls.some(([u]) => String(u).includes("/auth/")),
    ).toBe(false);
  });
  it("permite seguir leyendo si fallan los catálogos", async () => {
    preparar();
    const base = fetchPrueba.getMockImplementation()!;
    fetchPrueba.mockImplementation((u, o) =>
      String(u).includes("catalogos/")
        ? Promise.reject(new Error("Sin catálogo"))
        : base(u, o),
    );
    render(<ListadoPublico ruta="#publico" />);
    expect(
      await screen.findByRole("heading", { name: noticia().titulo }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/No se pudieron cargar las opciones/),
    ).toBeInTheDocument();
  });
  it("pagina sin perder sección y formato", async () => {
    preparar(noticia(), 25);
    render(<ListadoPublico ruta="#publico?id_seccion=s1&formato=nota" />);
    await screen.findByRole("heading", { name: noticia().titulo });
    expect(screen.getByRole("link", { name: "Siguiente →" })).toHaveAttribute(
      "href",
      "#publico?pagina=2&limite=10&id_seccion=s1&formato=nota",
    );
  });
  it("no muestra la portada cuando está oculta en las tarjetas", async () => {
    const n = noticia();
    n.portada = imagen();
    n.mostrar_portada_en_tarjeta = false;
    preparar(n);
    render(<ListadoPublico ruta="#publico" />);
    await screen.findByRole("heading", { name: n.titulo });
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
describe("Lectura pública", () => {
  it("muestra nota, fecha de Perú, firmas y referencias sin acciones internas", async () => {
    preparar();
    render(<LecturaPublica slug={noticia().slug} volver="#publico" />);
    await screen.findByRole("heading", { name: noticia().titulo });
    expect(
      screen.getByText("El encuentro se realizó en la plaza."),
    ).toBeInTheDocument();
    expect(screen.getByText("Por Ana Torres")).toBeInTheDocument();
    expect(screen.getByText(/Publicado el.*3:00/)).toBeInTheDocument();
    expect(
      screen.getByText("Entrevista a los organizadores."),
    ).toBeInTheDocument();
    expect(screen.getByText("Tradición")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /aprobar|Guardar|Enviar/i }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe(noticia().titulo + " · Portal de Noticias"));
  });
  it("presenta un 404 público sin revelar el motivo ni ofrecer un login", async () => {
    fetchPrueba.mockResolvedValue(
      respuesta({ message: "La noticia no está disponible." }, 404),
    );
    render(<LecturaPublica slug="oculta" volver="#publico" />);
    expect(
      await screen.findByRole("heading", {
        name: "Esta noticia no está disponible",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Iniciar sesión" }),
    ).not.toBeInTheDocument();
  });
  it("rechaza un slug inválido sin consultar la API", async () => {
    render(<LecturaPublica slug="../privado" volver="#publico" />);
    await screen.findByRole("heading", {
      name: "Esta noticia no está disponible",
    });
    expect(fetchPrueba).not.toHaveBeenCalled();
  });
  it("reintenta la lectura tras un fallo de conexión", async () => {
    fetchPrueba
      .mockRejectedValueOnce(new Error("Sin red"))
      .mockResolvedValue(respuesta(noticia()));
    render(<LecturaPublica slug={noticia().slug} volver="#publico" />);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Volver a intentar" }));
    expect(
      await screen.findByRole("heading", { name: noticia().titulo }),
    ).toBeInTheDocument();
  });
  it("representa vídeo mediante una inserción segura de YouTube", async () => {
    const n = noticia();
    n.formato = "video";
    n.video_principal = {
      url: "https://www.youtube.com/watch?v=AbCdEfGhI01",
      url_insercion: "https://www.youtube.com/embed/AbCdEfGhI01",
    };
    preparar(n);
    render(<LecturaPublica slug={n.slug} volver="#publico" />);
    expect(await screen.findByTitle("Vídeo: " + n.titulo)).toHaveAttribute(
      "src",
      n.video_principal.url_insercion,
    );
    expect(screen.getByTitle("Vídeo: " + n.titulo)).toHaveAttribute(
      "referrerpolicy",
      "strict-origin-when-cross-origin",
    );
    expect(
      screen.getByRole("link", { name: /Ver en YouTube/ }),
    ).toHaveAttribute("href", n.video_principal.url);
  });
  it("no crea un iframe para una dirección de vídeo no autorizada", async () => {
    const n = noticia();
    n.formato = "video";
    n.video_principal = {
      url: "https://privado.invalid",
      url_insercion: "https://privado.invalid/video",
    };
    preparar(n);
    render(<LecturaPublica slug={n.slug} volver="#publico" />);
    await screen.findByText("El vídeo no está disponible en este momento.");
    expect(screen.queryByTitle("Vídeo: " + n.titulo)).not.toBeInTheDocument();
  });
  it("recorre una galería con flechas, miniaturas, créditos y orden", async () => {
    const n = noticia();
    n.formato = "galeria";
    n.imagenes = [imagen(2), imagen(1)];
    preparar(n);
    render(<LecturaPublica slug={n.slug} volver="#publico" />);
    await screen.findByAltText("Imagen 1");
    expect(
      screen.getByRole("button", { name: "Imagen anterior" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Imagen siguiente" }));
    expect(screen.getByAltText("Imagen 2")).toBeInTheDocument();
    expect(screen.getByText("Imagen 2 de 2")).toBeInTheDocument();
    expect(screen.getByText("Crédito: Fotografía de Ana")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver imagen 1" }));
    expect(screen.getByAltText("Imagen 1")).toBeInTheDocument();
  });
  it("muestra la biografía y la foto aprobadas de una columna", async () => {
    const n = noticia();
    n.formato = "columna";
    n.autores[0].foto = { url: imagen().url };
    preparar(n);
    render(<LecturaPublica slug={n.slug} volver="#publico" />);
    await screen.findByRole("heading", { name: "Sobre la autoría" });
    expect(screen.getByText("Periodista cultural")).toBeInTheDocument();
    expect(screen.getByAltText("Retrato de Ana Torres")).toHaveAttribute(
      "src",
      imagen().url,
    );
  });
  it("mantiene portada y crédito en el detalle aunque se oculten en la tarjeta", async () => {
    const n = noticia();
    n.portada = { ...imagen(), funcion: "portada" };
    n.mostrar_portada_en_tarjeta = false;
    preparar(n);
    render(<LecturaPublica slug={n.slug} volver="#publico" />);
    expect(await screen.findByAltText("Imagen 1")).toBeInTheDocument();
    expect(screen.getByText("Crédito: Fotografía de Ana")).toBeInTheDocument();
  });
  it("limpia HTML peligroso antes de mostrar el cuerpo", async () => {
    const n = noticia();
    n.cuerpo_html =
      '<p>Texto permitido</p><script>alert(1)</script><img src="https://privado.invalid/x" onerror="alert(1)"><iframe src="https://privado.invalid"></iframe>';
    preparar(n);
    const { container } = render(
      <LecturaPublica slug={n.slug} volver="#publico" />,
    );
    await screen.findByText("Texto permitido");
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("Día 20: secciones, detalle y metadatos", () => {
  const meta = (selector: string) =>
    document.head.querySelector(selector)?.getAttribute("content");
  it("identifica la sección y conserva los filtros al cambiar de página", async () => {
    preparar(noticia(), 25);
    render(<ListadoPublico ruta="#publico?id_seccion=s1&formato=nota" />);
    await screen.findByRole("heading", { level: 1, name: "Cultura" });
    expect(screen.getByRole("link", { name: "Siguiente →" })).toHaveAttribute(
      "href",
      "#publico?pagina=2&limite=10&id_seccion=s1&formato=nota",
    );
    await waitFor(() =>
      expect(document.title).toBe("Cultura · Portal de Noticias"),
    );
    expect(meta('meta[name="description"]')).toContain("Noticias de Cultura");
    expect(
      within(screen.getByRole("navigation", { name: "Ubicación" })).getByText(
        "Cultura",
      ),
    ).toHaveAttribute("aria-current", "page");
  });
  it("distingue una sección vacía válida de una dirección inexistente", async () => {
    preparar(noticia(), 0);
    render(<ListadoPublico ruta="#publico?id_seccion=s1" />);
    await screen.findByRole("heading", {
      name: "No hay noticias para mostrar",
    });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Cultura",
    );
    await waitFor(() => expect(meta('meta[name="robots"]')).toBe("index, follow"));
  });
  it("explica una sección inexistente y evita indexar ese resultado", async () => {
    preparar(noticia(), 0);
    render(<ListadoPublico ruta="#publico?id_seccion=desconocida" />);
    await screen.findByRole("heading", {
      level: 1,
      name: "Sección no disponible",
    });
    expect(meta('meta[name="robots"]')).toBe("noindex, nofollow");
    expect(screen.getByRole("link", { name: "Limpiar" })).toHaveAttribute(
      "href",
      "#publico",
    );
  });
  it("conserva el nombre de una sección histórica que tiene noticias públicas", async () => {
    preparar();
    const base = fetchPrueba.getMockImplementation()!;
    fetchPrueba.mockImplementation((u, o) =>
      String(u).includes("catalogos/secciones")
        ? Promise.resolve(respuesta([]))
        : base(u, o),
    );
    render(<ListadoPublico ruta="#publico?id_seccion=s1" />);
    await screen.findByRole("heading", { level: 1, name: "Cultura" });
    expect(screen.queryByText("Sección no disponible")).not.toBeInTheDocument();
  });
  it("muestra una página desconocida sin consultar noticias ni acceso privado", async () => {
    window.history.replaceState({}, "", "/#publico/ruta-inventada");
    fetchPrueba.mockResolvedValue(respuesta({}));
    render(<Portal />);
    await screen.findByRole("heading", {
      name: "Esta página no está disponible",
    });
    expect(fetchPrueba).toHaveBeenCalledTimes(1);
    expect(fetchPrueba).toHaveBeenCalledWith('/api/publico/configuracion', expect.objectContaining({ credentials: 'omit' }));
    expect(meta('meta[name="robots"]')).toBe("noindex, nofollow");
  });
  it("enlaza el artículo con su sección y conserva el regreso a la página filtrada", async () => {
    preparar();
    const volver = "#publico?pagina=2&limite=10&id_seccion=s1&formato=nota";
    render(<LecturaPublica slug={noticia().slug} volver={volver} />);
    await screen.findByRole("heading", { name: noticia().titulo });
    const ruta = screen.getByRole("navigation", { name: "Ubicación" });
    expect(within(ruta).getByRole("link", { name: "Cultura" })).toHaveAttribute(
      "href",
      "#publico?pagina=1&limite=10&id_seccion=s1",
    );
    expect(
      screen.getByRole("link", { name: "← Volver a las noticias" }),
    ).toHaveAttribute("href", volver);
  });
  it("actualiza metadatos del artículo y los retira al salir", async () => {
    const n = noticia();
    n.portada = imagen();
    preparar(n);
    const tituloAnterior = document.title;
    const descripcionAnterior = meta('meta[name="description"]');
    const { unmount } = render(
      <LecturaPublica slug={n.slug} volver="#publico" />,
    );
    await screen.findByRole("heading", { name: n.titulo });
    await waitFor(() =>
      expect(meta('meta[name="description"]')).toBe(n.resumen_breve),
    );
    expect(meta('meta[property="og:type"]')).toBe("article");
    expect(meta('meta[property="og:image"]')).toBe(n.portada.url);
    expect(meta('meta[property="article:published_time"]')).toBe(
      n.publicada_en,
    );
    expect(meta('meta[name="robots"]')).toBe("index, follow");
    unmount();
    expect(document.title).toBe(tituloAnterior);
    expect(meta('meta[name="description"]')).toBe(
      descripcionAnterior ?? undefined,
    );
    expect(meta('meta[property="og:image"]')).toBeUndefined();
  });
  it("no conserva los metadatos de un artículo que dejó de estar disponible", async () => {
    preparar();
    const { rerender } = render(
      <LecturaPublica slug={noticia().slug} volver="#publico" />,
    );
    await screen.findByRole("heading", { name: noticia().titulo });
    fetchPrueba.mockResolvedValue(respuesta({}, 404));
    rerender(<LecturaPublica slug="noticia-retirada" volver="#publico" />);
    await screen.findByRole("heading", {
      name: "Esta noticia no está disponible",
    });
    expect(document.title).toBe("Noticia no disponible · Portal de Noticias");
    expect(meta('meta[name="robots"]')).toBe("noindex, nofollow");
    expect(meta('meta[property="article:published_time"]')).toBeUndefined();
    expect(screen.queryByText(noticia().titulo)).not.toBeInTheDocument();
  });
});

describe("Día 21: búsqueda del lector", () => {
  it("envía el texto y filtros, vuelve a la primera página y muestra relevancia", async () => {
    window.history.replaceState({}, "", "/#publico?pagina=3");
    preparar(noticia(), 25);
    render(<Portal />);
    await screen.findByLabelText("Buscar noticias");
    fireEvent.change(screen.getByLabelText("Buscar noticias"), {
      target: { value: "  feria comunitaria  " },
    });
    fireEvent.change(screen.getByLabelText("Sección"), {
      target: { value: "s1" },
    });
    fireEvent.change(screen.getByLabelText("Formato"), {
      target: { value: "nota" },
    });
    fireEvent.change(screen.getByLabelText("Fecha de publicación"), {
      target: { value: "7d" },
    });
    fireEvent.submit(
      screen.getByRole("form", { name: "Filtrar noticias públicas" }),
    );
    await act(async () =>
      window.dispatchEvent(new HashChangeEvent("hashchange")),
    );
    await screen.findByRole("heading", {
      level: 1,
      name: "Resultados de búsqueda",
    });
    expect(window.location.hash).toContain("pagina=1");
    expect(window.location.hash).toContain("q=feria+comunitaria");
    expect(
      await screen.findByText(/Más relevantes primero/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Siguiente →" })).toHaveAttribute(
      "href",
      "#publico?pagina=2&limite=10&id_seccion=s1&formato=nota&q=feria+comunitaria&periodo=7d",
    );
    expect(
      fetchPrueba.mock.calls.some(([u]) =>
        String(u).includes("q=feria+comunitaria&periodo=7d"),
      ),
    ).toBe(true);
  });
  it("envía días completos según Perú y conserva las fechas al volver al detalle", async () => {
    preparar();
    render(<Portal />);
    await screen.findByLabelText("Buscar noticias");
    fireEvent.change(screen.getByLabelText("Fecha de publicación"), {
      target: { value: "personalizado" },
    });
    fireEvent.input(screen.getByLabelText("Desde"), {
      target: { value: "2026-11-01" },
    });
    fireEvent.input(screen.getByLabelText("Hasta"), {
      target: { value: "2026-11-30" },
    });
    fireEvent.change(screen.getByLabelText("Buscar noticias"), {
      target: { value: "feria" },
    });
    fireEvent.submit(
      screen.getByRole("form", { name: "Filtrar noticias públicas" }),
    );
    await act(async () =>
      window.dispatchEvent(new HashChangeEvent("hashchange")),
    );
    await screen.findByRole("heading", {
      level: 1,
      name: "Resultados de búsqueda",
    });
    expect(screen.getByLabelText("Desde")).toHaveValue("2026-11-01");
    expect(screen.getByLabelText("Hasta")).toHaveValue("2026-11-30");
    const consulta = new URLSearchParams(window.location.hash.split("?")[1]);
    expect(consulta.get("desde")).toBe("2026-11-01T05:00:00.000Z");
    expect(consulta.get("hasta")).toBe("2026-12-01T05:00:00.000Z");
    const leer = screen.getByRole("link", { name: noticia().titulo });
    const enlace = leer.getAttribute("href")!;
    await act(async () => {
      window.location.hash = enlace;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await screen.findByRole("heading", { name: noticia().titulo });
    expect(
      screen.getByRole("link", { name: "← Volver a las noticias" }),
    ).toHaveAttribute("href", "#publico?" + consulta.toString());
  });
  it("explica qué consulta no encontró coincidencias y permite limpiar", async () => {
    preparar(noticia(), 0);
    render(<ListadoPublico ruta="#publico?q=tema-inexistente" />);
    await screen.findByText(
      /No encontramos coincidencias para «tema-inexistente»/,
    );
    expect(screen.getByText(/0 noticias disponibles/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Limpiar" })).toHaveAttribute(
      "href",
      "#publico",
    );
    expect(screen.getByLabelText("Buscar noticias")).toHaveValue(
      "tema-inexistente",
    );
  });
  it("no envía un texto compuesto solo por espacios", async () => {
    preparar();
    render(<Portal />);
    await screen.findByLabelText("Buscar noticias");
    fireEvent.change(screen.getByLabelText("Buscar noticias"), {
      target: { value: "   " },
    });
    fireEvent.submit(
      screen.getByRole("form", { name: "Filtrar noticias públicas" }),
    );
    await act(async () =>
      window.dispatchEvent(new HashChangeEvent("hashchange")),
    );
    expect(window.location.hash).not.toContain("q=");
  });
  it("cambiar de rango personalizado a período elimina las fechas anteriores", async () => {
    preparar();
    window.history.replaceState(
      {},
      "",
      "/#publico?desde=2026-11-01T05%3A00%3A00.000Z&hasta=2026-12-01T05%3A00%3A00.000Z",
    );
    render(<Portal />);
    await screen.findByLabelText("Hasta");
    fireEvent.change(screen.getByLabelText("Fecha de publicación"), {
      target: { value: "24h" },
    });
    fireEvent.submit(
      screen.getByRole("form", { name: "Filtrar noticias públicas" }),
    );
    await act(async () =>
      window.dispatchEvent(new HashChangeEvent("hashchange")),
    );
    expect(window.location.hash).toContain("periodo=24h");
    expect(window.location.hash).not.toMatch(/desde|hasta/);
  });
});

it("ofrece búsqueda en un recorrido separado con sus filtros reales", async () => {
  window.history.replaceState({}, "", "/#publico/buscar");
  preparar();
  render(<Portal />);
  expect(
    await screen.findByRole("heading", { name: "Buscar noticias" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Buscar" })).toHaveAttribute(
    "href",
    "#publico/buscar",
  );
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar noticias" }), {
    target: { value: "feria" },
  });
  fireEvent.submit(
    screen.getByRole("form", { name: "Filtrar noticias públicas" }),
  );
  await waitFor(() =>
    expect(window.location.hash).toContain("#publico/buscar?"),
  );
  expect(window.location.hash).toContain("q=feria");
});
it("comienza una sección con los filtros plegados y permite desplegarlos", async () => {
  preparar();
  render(<ListadoPublico ruta="#publico?id_seccion=s1" />);
  await screen.findByRole("heading", { name: noticia().titulo });
  expect(
    screen.queryByRole("form", { name: "Filtrar noticias públicas" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Filtrar esta sección" }));
  expect(
    screen.getByRole("form", { name: "Filtrar noticias públicas" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Sección")).toHaveValue("s1");
});
