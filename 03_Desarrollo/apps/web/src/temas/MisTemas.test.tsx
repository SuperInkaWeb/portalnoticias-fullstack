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
import { MisTemas } from "./MisTemas";
import type { Tema } from "./api-temas";

const fetchPrueba = vi.fn<typeof fetch>();
const actividad = vi.fn();
const accesoRechazado = vi.fn();
const respuesta = (codigo: number, cuerpo: unknown = {}) =>
  new Response(JSON.stringify(cuerpo), { status: codigo });
const temas: Tema[] = Array.from({ length: 5 }, (_, indice) => ({
  id_noticia: "tema-" + indice,
  estado_publicacion: indice === 1 ? "publicada" : "sin_publicar",
  actualizada_en: "2026-11-24T14:30:00.000Z",
  versiones: [
    {
      id_version_noticia: "version-" + indice,
      numero: 1,
      titulo: [
        "Feria de café",
        "Cultura local",
        "Deportes en la comunidad",
        "Educación y ciencia",
        "Teatro municipal",
      ][indice],
      resumen_breve:
        indice === 0 ? "Una jornada para compartir con la comunidad." : null,
      formato: indice === 4 ? null : "nota",
      estado_trabajo: indice % 2 ? "devuelta" : "borrador",
    },
  ],
}));

function pagina(elementos = temas, numero = 1, limite = 5) {
  return {
    resumen: {
      total: temas.length,
      borradores: 3,
      en_revision: 0,
      por_corregir: 2,
      publicadas: 1,
    },
    pagina: numero,
    limite,
    total: elementos.length,
    total_paginas: Math.ceil(elementos.length / limite),
    elementos: elementos.slice((numero - 1) * limite, numero * limite),
  };
}

async function listar(url: string | URL | Request) {
  const consulta = new URL(String(url), "http://localhost:3000").searchParams;
  const buscar = consulta.get("buscar")?.toLocaleLowerCase();
  const estado = consulta.get("estado_trabajo");
  const filtrados = temas.filter(
    (tema) =>
      (!buscar ||
        tema.versiones[0].titulo.toLocaleLowerCase().includes(buscar)) &&
      (!estado || tema.versiones[0].estado_trabajo === estado),
  );
  return respuesta(
    200,
    pagina(
      filtrados,
      Number(consulta.get("pagina") ?? 1),
      Number(consulta.get("limite") ?? 5),
    ),
  );
}

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  fetchPrueba.mockReset();
  actividad.mockReset();
  accesoRechazado.mockReset();
  vi.stubGlobal("fetch", fetchPrueba);
  fetchPrueba.mockImplementation(listar);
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

async function abrir() {
  render(<MisTemas actividad={actividad} accesoRechazado={accesoRechazado} />);
  await screen.findByText("Feria de café");
}
function ultimaConsulta() {
  return new URL(
    String(fetchPrueba.mock.calls.at(-1)?.[0]),
    "http://localhost:3000",
  ).searchParams;
}

describe("Mis temas del Editor", () => {
  it("consulta los borradores con cookie de sesión y presenta la última versión y su publicación", async () => {
    await abrir();
    expect(fetchPrueba).toHaveBeenCalledWith(
      "/api/noticias/mis-temas?pagina=1&limite=5",
      expect.objectContaining({
        credentials: "same-origin",
        cache: "no-store",
      }),
    );
    expect(
      screen.getByRole("table", { name: "Temas propios del Editor" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Una jornada para compartir con la comunidad."),
    ).toBeInTheDocument();
    expect(screen.getByText("Publicada · Versión 1")).toBeInTheDocument();
    expect(screen.getByText("Por definir")).toBeInTheDocument();
    expect(screen.getByText("5 temas encontrados")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();
    expect(actividad).toHaveBeenCalledOnce();
  });

  it("aplica título y estado juntos sobre el servidor", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Buscar por título"), {
      target: { value: "  CULTURA  " },
    });
    fireEvent.change(screen.getByLabelText("Estado de trabajo"), {
      target: { value: "devuelta" },
    });
    expect(fetchPrueba).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("1 tema encontrado"),
    );
    expect(ultimaConsulta().get("buscar")).toBe("CULTURA");
    expect(ultimaConsulta().get("estado_trabajo")).toBe("devuelta");
    expect(screen.queryByText("Feria de café")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Buscar por título")).toHaveValue("CULTURA");
  });

  it("codifica caracteres especiales y omite una búsqueda vacía", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Buscar por título"), {
      target: { value: "Café & 50%_\\" },
    });
    fireEvent.submit(screen.getByRole("form", { name: "Filtrar mis temas" }));
    await screen.findByRole("heading", { name: "No hay coincidencias" });
    expect(ultimaConsulta().get("buscar")).toBe("Café & 50%_\\");
    expect(ultimaConsulta().has("estado_trabajo")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    await screen.findByText("Feria de café");
    expect(ultimaConsulta().has("buscar")).toBe(false);
    expect(screen.getByLabelText("Estado de trabajo")).toHaveValue("");
  });

  it("pagina en el servidor y respeta los límites de anterior y siguiente", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Temas por página"), {
      target: { value: "2" },
    });
    await screen.findByText("Página 1 de 3");
    expect(screen.queryByText("Teatro municipal")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await screen.findByText("Página 2 de 3");
    await waitFor(() => expect(screen.getByRole("status")).toHaveFocus());
    expect(ultimaConsulta().get("pagina")).toBe("2");
    expect(screen.getByText("Deportes en la comunidad")).toBeInTheDocument();
    expect(screen.queryByText("Feria de café")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await screen.findByText("Página 3 de 3");
    expect(screen.getByText("Mostrando 5–5 de 5")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    await screen.findByText("Página 2 de 3");
    expect(ultimaConsulta().get("pagina")).toBe("2");
  });

  it("regresa a la primera página al cambiar filtros o tamaño, conservando el filtro aplicado", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Temas por página"), {
      target: { value: "2" },
    });
    await screen.findByText("Página 1 de 3");
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await screen.findByText("Página 2 de 3");
    fireEvent.change(screen.getByLabelText("Estado de trabajo"), {
      target: { value: "borrador" },
    });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Aplicar filtros" }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await screen.findByText("Página 1 de 2");
    expect(ultimaConsulta().get("pagina")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await screen.findByText("Página 2 de 2");
    await waitFor(() =>
      expect(screen.getByLabelText("Temas por página")).toBeEnabled(),
    );
    fireEvent.change(screen.getByLabelText("Temas por página"), {
      target: { value: "10" },
    });
    await screen.findByText("Página 1 de 1");
    expect(ultimaConsulta().get("pagina")).toBe("1");
    expect(ultimaConsulta().get("estado_trabajo")).toBe("borrador");
    expect(ultimaConsulta().get("limite")).toBe("10");
  });

  it("recupera la última página disponible si cambia el total en el servidor", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Temas por página"), {
      target: { value: "2" },
    });
    await screen.findByText("Página 1 de 3");
    fetchPrueba.mockResolvedValueOnce(
      respuesta(200, { ...pagina(temas.slice(0, 1), 2, 2), pagina: 2 }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await screen.findByText("Página 1 de 3");
    await waitFor(() => expect(ultimaConsulta().get("pagina")).toBe("1"));
  });

  it("distingue un listado sin temas y permite volver a cargarlo", async () => {
    fetchPrueba.mockResolvedValueOnce(respuesta(200, pagina([])));
    render(
      <MisTemas actividad={actividad} accesoRechazado={accesoRechazado} />,
    );
    await screen.findByRole("heading", {
      name: "Todavía no tienes temas",
    });
    expect(
      screen.queryByRole("navigation", { name: "Paginación de mis temas" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(await screen.findByText("Feria de café")).toBeInTheDocument();
  });

  it("presenta un error de conexión con reintento", async () => {
    fetchPrueba.mockRejectedValueOnce(new Error("Sin conexión"));
    render(
      <MisTemas actividad={actividad} accesoRechazado={accesoRechazado} />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudieron cargar tus temas",
    );
    fireEvent.click(screen.getByRole("button", { name: "Volver a intentar" }));
    expect(await screen.findByText("Feria de café")).toBeInTheDocument();
  });

  it.each([401, 403])(
    "comprueba la sesión ante una respuesta %s",
    async (codigo) => {
      fetchPrueba.mockResolvedValue(respuesta(codigo));
      render(
        <MisTemas actividad={actividad} accesoRechazado={accesoRechazado} />,
      );
      await waitFor(() => expect(accesoRechazado).toHaveBeenCalledOnce());
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
    },
  );

  it("ignora respuestas antiguas cuando se aplican filtros durante una carga", async () => {
    let resolver!: (valor: Response) => void;
    fetchPrueba.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolver = resolve;
        }),
    );
    render(
      <MisTemas actividad={actividad} accesoRechazado={accesoRechazado} />,
    );
    fireEvent.change(screen.getByLabelText("Buscar por título"), {
      target: { value: "Teatro" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await screen.findByText("Teatro municipal");
    await act(async () => resolver(respuesta(200, pagina())));
    expect(screen.queryByText("Feria de café")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 tema encontrado");
  });

  it("explica los estados en una ventana sobre la tabla", async () => {
    await abrir();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "¿Qué significa cada estado?" }),
    );
    expect(
      screen.getByRole("dialog", { name: "¿Qué significa cada estado?" }),
    ).toBeVisible();
    expect(
      screen.getByText(/Versión que el Supervisor devolvió/),
    ).toBeVisible();
    expect(
      screen.getByText(/Una noticia puede seguir publicada/),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Ayuda del formulario" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Acceso a Mis temas desde el panel", () => {
  it.each(["supervisor", "superadmin"])(
    "no consulta borradores para %s aunque abra el enlace directo",
    async (rol) => {
      window.history.replaceState({}, "", "/#mis-temas");
      fetchPrueba.mockResolvedValue(
        respuesta(200, { autenticado: true, nombre: "Prueba", rol }),
      );
      render(<App />);
      await screen.findByRole("heading", { name: "Acceso restringido" });
      expect(
        screen.queryByRole("link", { name: "Mis temas" }),
      ).not.toBeInTheDocument();
      expect(fetchPrueba).toHaveBeenCalledTimes(1);
    },
  );

  it("permite al Editor entrar, volver a Inicio y detecta el vencimiento de sesión", async () => {
    let vigente = true;
    fetchPrueba.mockImplementation(async (url) => {
      if (url === "/api/auth/sesion")
        return respuesta(vigente ? 200 : 401, {
          autenticado: true,
          nombre: "Prueba",
          rol: "editor",
        });
      return vigente ? listar(url) : respuesta(401);
    });
    render(<App />);
    expect(
      await screen.findByRole("link", { name: "Mis temas" }),
    ).toHaveAttribute("href", "#mis-temas");
    await act(async () => {
      window.location.hash = "#mis-temas";
      window.dispatchEvent(new Event("hashchange"));
    });
    await screen.findByText("Feria de café");
    fireEvent.click(screen.getByRole("link", { name: "Ir al contenido" }));
    expect(window.location.hash).toBe("#mis-temas");
    await act(async () => {
      window.location.hash = "#inicio";
      window.dispatchEvent(new Event("hashchange"));
    });
    await screen.findByRole("heading", { name: /Bienvenido/ });
    await act(async () => {
      window.location.hash = "#mis-temas";
      window.dispatchEvent(new Event("hashchange"));
    });
    await screen.findByText("Feria de café");
    vigente = false;
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Tu sesión ha finalizado",
    );
  });
});

it("fusiona resumen de estados y filtros sin perder las acciones de consulta", async () => {
  await abrir();
  expect(
    screen.getByRole("region", { name: "Resumen de todos mis temas" }),
  ).toHaveTextContent("5 en total");
  expect(screen.getAllByRole("link", { name: "Editar" })).toHaveLength(3);
  expect(screen.getAllByRole("link", { name: "Corregir" })).toHaveLength(2);
  fireEvent.click(
    screen.getByRole("button", { name: "Filtrar: Por corregir" }),
  );
  await waitFor(() =>
    expect(ultimaConsulta().get("estado_trabajo")).toBe("devuelta"),
  );
  await waitFor(() =>
    expect(screen.queryByText("Feria de café")).not.toBeInTheDocument(),
  );
  expect(screen.getByText("Cultura local")).toBeInTheDocument();
});

it("mantiene los totales globales al paginar y filtrar", async () => {
  await abrir();
  expect(
    screen.getByRole("button", { name: "Filtrar: Borradores" }),
  ).toHaveTextContent("3");
  fireEvent.change(screen.getByLabelText("Temas por página"), {
    target: { value: "2" },
  });
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("5 temas encontrados"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
  await waitFor(() =>
    expect(screen.getByText("Página 2 de 3")).toBeInTheDocument(),
  );
  expect(
    screen.getByRole("button", { name: "Filtrar: Borradores" }),
  ).toHaveTextContent("3");
  fireEvent.click(
    screen.getByRole("button", { name: "Filtrar: Por corregir" }),
  );
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("2 temas encontrados"),
  );
  expect(
    screen.getByRole("button", { name: "Filtrar: Borradores" }),
  ).toHaveTextContent("3");
});

it("confirma el envío a Papelera y actualiza el listado", async () => {
  let retirado = false;
  fetchPrueba.mockImplementation(async (url, opciones) => {
    if (String(url).endsWith("/papelera") && opciones?.method === "POST") {
      retirado = true;
      return respuesta(200, {});
    }
    if (retirado) return respuesta(200, pagina([]));
    return listar(url);
  });
  await abrir();
  fireEvent.click(
    screen.getAllByRole("button", { name: "Enviar a Papelera" })[0],
  );
  const dialogo = screen.getByRole("dialog", {
    name: "Enviar tema a Papelera",
  });
  expect(dialogo).toHaveTextContent("podrás restaurarlo");
  expect(
    within(dialogo).getByRole("button", { name: "Enviar a Papelera" }),
  ).toBeDisabled();
  fireEvent.change(
    within(dialogo).getByLabelText("Escribe el título exacto para confirmar"),
    { target: { value: "Feria de café" } },
  );
  fireEvent.click(
    within(dialogo).getByRole("button", { name: "Enviar a Papelera" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(
    await screen.findByText("Todavía no tienes temas"),
  ).toBeInTheDocument();
  expect(retirado).toBe(true);
});
it("Papelera solo ofrece consulta y utiliza su propio listado", async () => {
  render(
    <MisTemas
      papelera
      actividad={actividad}
      accesoRechazado={accesoRechazado}
    />,
  );
  await screen.findByText("Feria de café");
  expect(String(fetchPrueba.mock.calls[0][0])).toContain(
    "/api/noticias/papelera?",
  );
  expect(
    screen.queryByRole("link", { name: "Editar" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Enviar a Papelera" }),
  ).not.toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: "Consultar" })[0]).toHaveAttribute(
    "href",
    "#papelera/tema-0",
  );
  expect(
    screen.queryByRole("link", { name: "Nueva noticia" }),
  ).not.toBeInTheDocument();
});

it("restaura desde Papelera solo después de escribir el título exacto", async () => {
  const elemento = { ...temas[0], puede_eliminar_definitivamente: true };
  let restaurado = false;
  fetchPrueba.mockImplementation(async (url, opciones) => {
    if (String(url).endsWith("/restaurar")) {
      restaurado = true;
      expect(JSON.parse(String(opciones?.body))).toMatchObject({
        titulo_confirmacion: "Feria de café",
      });
      return respuesta(200, {});
    }
    return respuesta(200, pagina(restaurado ? [] : [elemento]));
  });
  render(
    <MisTemas
      papelera
      actividad={actividad}
      accesoRechazado={accesoRechazado}
    />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Restaurar" }));
  const dialogo = screen.getByRole("dialog", { name: "Restaurar tema" });
  const confirmar = within(dialogo).getByRole("button", {
    name: "Restaurar tema",
  });
  fireEvent.change(
    within(dialogo).getByLabelText("Escribe el título exacto para confirmar"),
    { target: { value: "Feria" } },
  );
  expect(confirmar).toBeDisabled();
  expect(restaurado).toBe(false);
  fireEvent.change(
    within(dialogo).getByLabelText("Escribe el título exacto para confirmar"),
    { target: { value: "Feria de café" } },
  );
  fireEvent.click(confirmar);
  expect(await screen.findByText("La Papelera está vacía")).toBeInTheDocument();
});
it("impide eliminar desde la interfaz los temas con historial editorial", async () => {
  fetchPrueba.mockResolvedValue(
    respuesta(
      200,
      pagina([{ ...temas[0], puede_eliminar_definitivamente: false }]),
    ),
  );
  render(
    <MisTemas
      papelera
      actividad={actividad}
      accesoRechazado={accesoRechazado}
    />,
  );
  expect(
    await screen.findByRole("button", { name: "Eliminar definitivamente" }),
  ).toBeDisabled();
  expect(screen.getByRole("button", { name: "Restaurar" })).toBeEnabled();
});
it("solicita el título y usa DELETE únicamente para un borrador eliminable", async () => {
  let eliminado = false;
  fetchPrueba.mockImplementation(async (_url, opciones) => {
    if (opciones?.method === "DELETE") {
      eliminado = true;
      expect(JSON.parse(String(opciones.body)).titulo_confirmacion).toBe(
        "Feria de café",
      );
      return respuesta(200, { eliminado: true });
    }
    return respuesta(
      200,
      pagina(
        eliminado
          ? []
          : [{ ...temas[0], puede_eliminar_definitivamente: true }],
      ),
    );
  });
  render(
    <MisTemas
      papelera
      actividad={actividad}
      accesoRechazado={accesoRechazado}
    />,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Eliminar definitivamente" }),
  );
  const dialogo = screen.getByRole("dialog", {
    name: "Eliminar borrador definitivamente",
  });
  expect(dialogo).toHaveTextContent("no se puede deshacer");
  const confirmar = within(dialogo).getByRole("button", {
    name: "Eliminar definitivamente",
  });
  expect(confirmar).toBeDisabled();
  fireEvent.change(
    within(dialogo).getByLabelText("Escribe el título exacto para confirmar"),
    { target: { value: "Feria de café" } },
  );
  fireEvent.click(confirmar);
  expect(await screen.findByText("La Papelera está vacía")).toBeInTheDocument();
});

it("la ayuda de Papelera explica consulta, restauración y eliminación en lugar de estados de revisión", async () => {
  fetchPrueba.mockResolvedValue(respuesta(200, pagina([])));
  render(
    <MisTemas
      papelera
      actividad={actividad}
      accesoRechazado={accesoRechazado}
    />,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "¿Cómo funciona la Papelera?" }),
  );
  const ayuda = screen.getByRole("dialog", {
    name: "¿Cómo funciona la Papelera?",
  });
  expect(ayuda).toHaveTextContent("Restaurar");
  expect(ayuda).toHaveTextContent("Eliminar definitivamente");
  expect(ayuda).toHaveTextContent("cinco borradores activos");
  expect(ayuda).toHaveTextContent(
    "no esté publicada, programada ni pendiente de revisión",
  );
  expect(
    within(ayuda).queryByText("Pendiente de aprobación"),
  ).not.toBeInTheDocument();
});

it.each([false, true])(
  "conserva los resultados al actualizar, papelera=%s",
  async (papelera) => {
    fetchPrueba.mockResolvedValue(respuesta(200, pagina()));
    render(
      <MisTemas
        actividad={actividad}
        accesoRechazado={accesoRechazado}
        papelera={papelera}
      />,
    );
    await screen.findByText("Feria de café");
    let completar!: (r: Response) => void;
    fetchPrueba.mockImplementation(
      () =>
        new Promise<Response>((resolver) => {
          completar = resolver;
        }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(screen.getByText("Feria de café")).toBeInTheDocument();
    expect(
      screen.queryByText("Actualizando tus temas…"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    await act(async () => completar(respuesta(200, pagina(temas.slice(1)))));
    await waitFor(() =>
      expect(screen.queryByText("Feria de café")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Cultura local")).toBeInTheDocument();
  },
);

it("el administrador lista publicaciones globales sin acciones de edición", async () => {
  fetchPrueba.mockResolvedValue(respuesta(200, pagina()));
  render(
    <MisTemas
      administracion
      actividad={actividad}
      accesoRechazado={accesoRechazado}
    />,
  );
  await screen.findByText("Feria de café");
  expect(
    screen.getByRole("heading", { name: "Publicaciones de todos los equipos" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Nueva noticia" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Editar" }),
  ).not.toBeInTheDocument();
  expect(
    fetchPrueba.mock.calls.some(([url]) =>
      String(url).includes("/api/administracion/noticias?"),
    ),
  ).toBe(true);
});
