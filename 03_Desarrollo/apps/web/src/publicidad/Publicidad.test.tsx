import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicidadAdmin } from "./PublicidadAdmin";
import { PublicidadPublica } from "./PublicidadPublica";
import { lugares, type Anuncio } from "./modelos";

const responder = vi.fn<typeof fetch>();
const cliente = "ca-pub-1234567890123456";
const urlGoogle = "https://pagead2.googlesyndication.com/";

function anuncio(ubicacion: Anuncio["ubicacion"]): Anuncio {
  return {
    ubicacion,
    propio: {
      id: ubicacion,
      imagen: "/api/publico/publicidad/imagenes/" + ubicacion,
      destino_url: "https://campana.invalid/",
      texto_alternativo: "Material " + ubicacion,
      vigencia_ms: 30_000,
    },
    adsense: null,
  };
}

function mostrar(anuncios: Anuncio[], ancho: number) {
  vi.stubGlobal("innerWidth", ancho);
  responder.mockResolvedValue(new Response(JSON.stringify({ anuncios })));
  render(
    <PublicidadPublica ruta="#publico" habilitado>
      <h1>Noticias</h1>
    </PublicidadPublica>,
  );
}

describe("Publicidad del portal", () => {
  beforeEach(() => {
    responder.mockReset();
    vi.stubGlobal("fetch", responder);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("colapsa una creatividad rota y recupera el espacio cuando cambia la imagen", async () => {
    const primera = anuncio("superior");
    responder.mockResolvedValue(new Response(JSON.stringify({ anuncios: [primera] })));
    const vista = render(<PublicidadPublica ruta="#uno" habilitado><h1>Noticias</h1></PublicidadPublica>);
    fireEvent.error(await screen.findByRole("img", { name: "Material superior" }));
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(document.querySelector(`script[src^="${urlGoogle}"]`)).toBeNull();
    const segunda = anuncio("superior"); segunda.propio!.imagen += "?version=2";
    responder.mockResolvedValue(new Response(JSON.stringify({ anuncios: [segunda] })));
    vista.rerender(<PublicidadPublica ruta="#dos" habilitado><h1>Noticias</h1></PublicidadPublica>);
    await waitFor(() => expect(screen.getByRole("img", { name: "Material superior" })).toHaveAttribute("src", segunda.propio!.imagen));
    expect(screen.getByRole("complementary", { name: "Publicidad superior" })).toBeInTheDocument();
  });

  it("muestra las tres ubicaciones en escritorio y abre el enlace propio como patrocinado", async () => {
    mostrar(
      lugares.map((ubicacion) => anuncio(ubicacion)),
      1200,
    );
    const lateral = await screen.findByRole("complementary", {
      name: "Publicidad lateral",
    });
    expect(
      within(lateral).getByRole("link", { name: "Material lateral" }),
    ).toHaveAttribute("rel", "sponsored noopener noreferrer");
    expect(screen.getAllByRole("complementary")).toHaveLength(3);
    expect(document.querySelector(`script[src^="${urlGoogle}"]`)).toBeNull();
  });

  it("omite el lateral y su script de AdSense en móvil", async () => {
    mostrar(
      [
        anuncio("superior"),
        {
          ubicacion: "lateral",
          propio: null,
          adsense: { cliente, unidad: "12345" },
        },
        anuncio("inferior"),
      ],
      390,
    );
    expect(
      await screen.findByRole("img", { name: "Material superior" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Material inferior" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("complementary")).toHaveLength(2);
    expect(document.querySelector(`script[src^="${urlGoogle}"]`)).toBeNull();
  });

  it("reserva el espacio de AdSense si está habilitado y lo colapsa si no hay anuncio", async () => {
    mostrar(
      [
        {
          ubicacion: "superior",
          propio: null,
          adsense: { cliente, unidad: "12345" },
        },
      ],
      1200,
    );
    const superior = await screen.findByRole("complementary", {
      name: "Publicidad superior",
    });
    const bloque = superior.querySelector("ins");
    expect(bloque).toHaveAttribute("data-ad-slot", "12345");
    const script = document.querySelector(`script[src^="${urlGoogle}"]`);
    expect(script).not.toBeNull();
    try {
      bloque?.setAttribute("data-ad-status", "unfilled");
      await waitFor(() => expect(superior).not.toBeInTheDocument());
    } finally {
      script?.dispatchEvent(new Event("error"));
    }
  });

  it("no deja espacios publicitarios cuando la API no devuelve anuncios", async () => {
    mostrar([], 1200);
    await waitFor(() => expect(responder).toHaveBeenCalled());
    expect(
      screen.getByRole("heading", { name: "Noticias" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });
  it("simula creatividades vigentes con imágenes privadas y respeta modalidad y vigencia", async () => {
    const ahora = Date.now();
    const banners = lugares.map(ubicacion => ({
      ...anuncio(ubicacion).propio, id: ubicacion, ubicacion, activo: true,
      imagen: "/api/administracion/publicidad/imagenes/" + ubicacion,
      nombre_banner: "Campaña " + ubicacion, inicio_en: new Date(ahora - 1000).toISOString(),
      fin_en: new Date(ahora + 60_000).toISOString(), actualizado_en: new Date(ahora).toISOString(),
    }));
    banners[1].inicio_en = new Date(ahora + 120_000).toISOString();
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL = vi.fn(() => "blob:vista-superior");
      static revokeObjectURL = vi.fn();
    });
    responder.mockImplementation(async url => String(url).includes("/imagenes/") ? new Response(new Uint8Array([1, 2, 3]), {
      headers: { "Content-Type": "image/jpeg" },
    }) : new Response(JSON.stringify({
      banners, espacios: lugares.map(ubicacion => ({ ubicacion, modalidad: ubicacion === "lateral" ? "adsense" : ubicacion === "inferior" ? "desactivada" : "propia" })),
    })));
    render(<PublicidadAdmin actividad={vi.fn()} accesoRechazado={vi.fn()} />);
    const vista = (await screen.findByRole("heading", { name: "Vista previa de los espacios" })).parentElement!;
    const simulacion = within(vista);
    const foto = await simulacion.findByRole("img", { name: "Material superior" });
    expect(foto).toHaveAttribute("src", "blob:vista-superior");
    expect(responder.mock.calls.some(([url, opciones]) => String(url).endsWith("/imagenes/superior") && opciones?.credentials === "same-origin")).toBe(true);
    expect(simulacion.getByText("AdSense como respaldo", { selector: "p" })).toBeVisible();
    expect(simulacion.getByText("Desactivado")).toBeVisible();
    fireEvent.error(foto);
    expect(simulacion.getByText("No se pudo visualizar la imagen.")).toBeVisible();
    fireEvent.click(simulacion.getByRole("button", { name: "Reintentar imagen" }));
    expect(await simulacion.findByRole("img", { name: "Material superior" })).toBeVisible();
  });
  it("no atribuye un error de imagen a un bloqueador aunque la sugerencia esté activada", async () => {
    responder.mockImplementation(async () => new Response(JSON.stringify({ anuncios: [anuncio("superior")] })));
    render(<PublicidadPublica ruta="#" habilitado sugerir><h1>Noticias</h1></PublicidadPublica>);
    fireEvent.error(await screen.findByRole("img", { name: "Material superior" }));
    expect(screen.queryByText(/Si usas un bloqueador/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Noticias" })).toBeVisible();
  });
  it("confirma un bloqueo diferencial repetido, permite reintentar y muestra el modal una sola vez por sesión", async () => {
    sessionStorage.removeItem("superinka.aviso-publicidad.presentado");
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute("open", ""); } });
    Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute("open"); } });
    vi.stubGlobal("Image", class {
      naturalWidth = 4;
      naturalHeight = 4;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      removeAttribute() {}
      set src(url: string) {
        queueMicrotask(() => url.includes("/diagnostico/publicidad/") ? this.onerror?.() : this.onload?.());
      }
    });
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4" viewBox="0 0 4 4"><rect width="4" height="4" fill="#777"/></svg>';
    responder.mockImplementation(async url => {
      const ruta = String(url);
      if (ruta.includes("/diagnostico/publicidad/")) throw new TypeError("Failed to fetch");
      if (ruta.includes("/diagnostico/control/")) return new Response(svg, { headers: { "Content-Type": "image/svg+xml" } });
      return new Response(JSON.stringify({ anuncios: [anuncio("superior")] }));
    });
    const vista = render(<PublicidadPublica ruta="#" habilitado sugerir><h1>Noticias</h1></PublicidadPublica>);
    fireEvent.error(await screen.findByRole("img", { name: "Material superior" }));
    const modal = within(await screen.findByRole("dialog", { name: "Permite la publicidad en nuestro portal" }));
    const consultasSonda = () => responder.mock.calls.filter(([url]) => String(url).includes("/diagnostico/publicidad/")).length;
    expect(consultasSonda()).toBe(2);
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    fireEvent.click(modal.getByRole("button", { name: "Ya permití la publicidad" }));
    fireEvent.error(await screen.findByRole("img", { name: "Material superior" }));
    await waitFor(() => expect(consultasSonda()).toBe(4));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Noticias" })).toBeVisible();
    vista.unmount();
    expect(sessionStorage.getItem("superinka.aviso-publicidad.presentado")).toBe("1");
    sessionStorage.removeItem("superinka.aviso-publicidad.presentado");
  });

  it("cambia la vista previa administrativa de tres espacios a dos", async () => {
    responder.mockResolvedValue(
      new Response(
        JSON.stringify({
          banners: [],
          espacios: lugares.map((ubicacion) => ({
            ubicacion,
            modalidad: "propia",
            adsense_cliente: null,
            adsense_unidad: null,
          })),
        }),
      ),
    );
    render(<PublicidadAdmin actividad={vi.fn()} accesoRechazado={vi.fn()} />);
    const movil = await screen.findByRole("button", { name: "Móvil" });
    expect(screen.getByText("Lateral · 300 × 600 px")).toBeInTheDocument();
    fireEvent.click(movil);
    expect(movil).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.queryByText("Lateral · 300 × 600 px"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Superior · 970 × 250 px")).toBeInTheDocument();
    expect(screen.getByText("Inferior · 970 × 250 px")).toBeInTheDocument();
  });
  it.each(["propia", "adsense", "desactivada"] as const)("guarda modalidad %s sin enviar ubicación y vuelve a consultar", async (modalidad) => {
    const datos = { banners: [], espacios: [{
      ubicacion: "superior", modalidad: "propia", adsense_cliente: null, adsense_unidad: null,
    }] };
    responder.mockImplementation(async (_url, init) => new Response(JSON.stringify(
      init?.method === "PUT" ? {} : datos,
    )));
    render(<PublicidadAdmin actividad={vi.fn()} accesoRechazado={vi.fn()} />);
    const form = within(await screen.findByRole("form", { name: "Configurar espacio Superior" }));
    fireEvent.change(form.getByLabelText("Modalidad de Superior"), { target: { value: modalidad } });
    if (modalidad === "adsense") {
      fireEvent.change(form.getByLabelText("ID público de editor"), { target: { value: cliente } });
      fireEvent.change(form.getByLabelText("ID público de unidad"), { target: { value: "12345" } });
    }
    fireEvent.click(form.getByRole("button", { name: "Guardar modalidad" }));
    await screen.findByText("Modalidad guardada.");
    const put = responder.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(put?.[0]).toContain("/espacios/superior");
    expect(JSON.parse(String(put?.[1]?.body))).toEqual(modalidad === "adsense"
      ? { modalidad, adsense_cliente: cliente, adsense_unidad: "12345" } : { modalidad });
    await waitFor(() => expect(responder.mock.calls.filter(([, init]) => init?.method === "GET")).toHaveLength(2));
  });
});
