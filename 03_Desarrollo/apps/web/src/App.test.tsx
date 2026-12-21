import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

const fetchPrueba = vi.fn<typeof fetch>();
const respuesta = (codigo: number, cuerpo: unknown = {}) =>
  new Response(JSON.stringify(cuerpo), { status: codigo });

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  fetchPrueba.mockReset();
  vi.stubGlobal("fetch", fetchPrueba);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Acceso del personal", () => {
  it("consulta la sesión y ofrece el ingreso real de Auth0 cuando recibe 401", async () => {
    fetchPrueba.mockResolvedValue(respuesta(401));
    render(<App />);
    expect(
      await screen.findByRole("link", { name: "Iniciar sesión" }),
    ).toHaveAttribute("href", "/api/auth/login");
    expect(fetchPrueba).toHaveBeenCalledWith(
      "/api/auth/sesion",
      expect.objectContaining({
        credentials: "same-origin",
        cache: "no-store",
      }),
    );
  });

  it.each([
    ["editor", "Editor"],
    ["supervisor", "Supervisor"],
    ["superadmin", "Superadministrador"],
  ])("muestra nombre y perfil de la cuenta %s", async (rol, etiqueta) => {
    fetchPrueba.mockResolvedValue(
      respuesta(200, { autenticado: true, nombre: "Persona de prueba", rol }),
    );
    render(<App />);
    await screen.findByRole("heading", { name: /Bienvenido, Persona de prueba/ });
    expect(
      within(screen.getByRole("main")).getByText(etiqueta),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Bienvenido, Persona de prueba/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Cerrar sesión/ })).toHaveAttribute(
      "href",
      "/api/auth/logout",
    );
  });

  it("explica el acceso denegado al recibir 403", async () => {
    fetchPrueba.mockResolvedValue(respuesta(403));
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se autorizó el acceso",
    );
    expect(
      screen.getByRole("link", { name: "Salir y usar otra cuenta" }),
    ).toHaveAttribute("href", "/api/auth/logout");
  });

  it("rechaza una respuesta con perfil desconocido", async () => {
    fetchPrueba.mockResolvedValue(
      respuesta(200, {
        autenticado: true,
        nombre: "Prueba",
        rol: "desconocido",
      }),
    );
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se autorizó el acceso",
    );
  });

  it("permite reintentar si falla la conexión", async () => {
    fetchPrueba
      .mockRejectedValueOnce(new Error("Fallo de red"))
      .mockResolvedValue(respuesta(401));
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Volver a intentar/ }),
    );
    expect(
      await screen.findByRole("link", { name: "Iniciar sesión" }),
    ).toBeInTheDocument();
  });

  it("detecta la revocación cuando se vuelve a comprobar la sesión", async () => {
    fetchPrueba
      .mockResolvedValueOnce(
        respuesta(200, { autenticado: true, nombre: "Prueba", rol: "editor" }),
      )
      .mockResolvedValue(respuesta(403));
    render(<App />);
    await screen.findByRole("heading", { name: /Bienvenido/ });
    fireEvent(window, new Event("focus"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se autorizó el acceso",
    );
  });

  it("explica la sesión vencida después de una sesión autenticada", async () => {
    fetchPrueba
      .mockResolvedValueOnce(
        respuesta(200, { autenticado: true, nombre: "Prueba", rol: "editor" }),
      )
      .mockResolvedValue(respuesta(401));
    render(<App />);
    await screen.findByRole("heading", { name: /Bienvenido/ });
    fireEvent(window, new Event("focus"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Tu sesión ha finalizado",
    );
    expect(
      screen.getByRole("link", { name: "Volver a iniciar sesión" }),
    ).toBeInTheDocument();
  });

  it("muestra el aviso de inactividad sin mantener la sesión mediante sondeos", async () => {
    vi.useFakeTimers();
    fetchPrueba
      .mockResolvedValueOnce(
        respuesta(200, { autenticado: true, nombre: "Prueba", rol: "editor" }),
      )
      .mockResolvedValue(respuesta(401));
    render(<App />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(28 * 60 * 1000);
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Tu sesión está por vencer",
    );
    expect(fetchPrueba.mock.calls.filter(([url]) => String(url).includes("/api/auth/sesion"))).toHaveLength(1);
    expect(fetchPrueba.mock.calls.filter(([url]) => String(url).includes("/notificaciones/contador")).length).toBeGreaterThan(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Tu sesión ha finalizado",
    );
  });

  it("actualiza el contador de notificaciones en la misma vista y anuncia la cantidad", async () => {
    vi.useFakeTimers();
    let cantidad = 1;
    fetchPrueba.mockImplementation(async (url) => String(url).includes("notificaciones/contador")
      ? respuesta(200, { no_leidas: cantidad })
      : respuesta(200, { autenticado: true, nombre: "Prueba", rol: "editor" }));
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByRole("link", { name: "Notificaciones, 1 aviso sin leer" })).toBeInTheDocument();
    cantidad = 3;
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(screen.getByRole("link", { name: "Notificaciones, 3 avisos sin leer" })).toBeInTheDocument();
  });

  it("presenta el rechazo que llega del callback de Auth0", async () => {
    window.history.replaceState({}, "", "/?acceso=denegado");
    render(<App />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No se autorizó el acceso",
    );
    expect(fetchPrueba).not.toHaveBeenCalled();
  });
});

it("permite plegar el menú lateral sin cambiar de espacio ni de perfil", async () => {
  fetchPrueba.mockResolvedValue(
    respuesta(200, { autenticado: true, nombre: "Editora", rol: "editor" }),
  );
  render(<App />);
  const ocultar = await screen.findByRole("button", { name: "Ocultar menú" });
  expect(
    screen.getByRole("navigation", { name: "Panel del personal" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Mis temas" })).toBeInTheDocument();
  fireEvent.click(ocultar);
  expect(
    screen.getByRole("navigation", { name: "Panel del personal" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Mis temas" })).toHaveAttribute(
    "title",
    "Mis temas",
  );
  expect(screen.getByRole("button", { name: "Mostrar menú" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  fireEvent.click(screen.getByRole("button", { name: "Mostrar menú" }));
  expect(
    screen.getByRole("navigation", { name: "Panel del personal" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Catálogos" }),
  ).not.toBeInTheDocument();
});
it("en móvil abre y cierra el menú con Escape y devuelve el foco al botón", async () => {
  const anterior = window.innerWidth;
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 390,
  });
  try {
    fetchPrueba.mockResolvedValue(
      respuesta(200, { autenticado: true, nombre: "Editora", rol: "editor" }),
    );
    render(<App />);
    const boton = await screen.findByRole("button", { name: "Mostrar menú" });
    fireEvent.click(boton);
    expect(
      screen.getByRole("navigation", { name: "Panel del personal" }),
    ).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.getElementById("contenido")).toHaveAttribute("inert");
    expect(
      screen.getByRole("button", { name: "Cerrar navegación" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("navigation", { name: "Panel del personal" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mostrar menú" })).toHaveFocus();
    expect(document.body.style.overflow).not.toBe("hidden");
    expect(document.getElementById("contenido")).not.toHaveAttribute("inert");
  } finally {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: anterior,
    });
  }
});

it.each([
  ["editor", "Mis temas", "Catálogos"],
  ["supervisor", "Bandeja de revisión", "Nueva noticia"],
  ["superadmin", "Catálogos", "Bandeja de revisión"],
])(
  "ofrece dashboard y navegación con iconos solo para %s",
  async (rol, acceso, ajeno) => {
    fetchPrueba.mockResolvedValue(
      respuesta(200, { autenticado: true, nombre: "Prueba", rol }),
    );
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "Tu jornada" }),
    ).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Panel del personal" });
    expect(nav.querySelector(`a[aria-label="${acceso}"] svg`)).not.toBeNull();
    expect(screen.queryByRole("link", { name: ajeno })).not.toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ocultar menú" }));
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: acceso })).toHaveAttribute(
      "title",
      acceso,
    );
  },
);

it.each([
  ["editor", "#catalogos"],
  ["editor", "#revision"],
  ["supervisor", "#mis-temas"],
  ["supervisor", "#biblioteca"],
  ["superadmin", "#nueva-noticia"],
  ["superadmin", "#papelera"],
])(
  "rechaza la navegación directa de %s hacia %s sin consultar datos del módulo",
  async (rol, ruta) => {
    window.history.replaceState({}, "", "/" + ruta);
    fetchPrueba.mockResolvedValue(
      respuesta(200, { autenticado: true, nombre: "Prueba", rol }),
    );
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "Acceso restringido" }),
    ).toBeInTheDocument();
    expect(fetchPrueba).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("link", { name: "Volver al inicio" }),
    ).toHaveAttribute("href", "#inicio");
    expect(screen.queryByRole("link", { name: "Inicio" })).not.toHaveAttribute(
      "aria-current",
    );
    await act(async () => {
      window.location.hash = "#inicio";
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(
      await screen.findByRole("heading", { name: /Bienvenido/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  },
);
it("trata una ruta inexistente sin abrir un módulo ni perder la sesión", async () => {
  window.history.replaceState({}, "", "/#ruta-inexistente");
  fetchPrueba.mockResolvedValue(
    respuesta(200, { autenticado: true, nombre: "Prueba", rol: "editor" }),
  );
  render(<App />);
  expect(
    await screen.findByRole("heading", { name: "Página no disponible" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Cerrar sesión" }),
  ).toBeInTheDocument();
  expect(fetchPrueba).toHaveBeenCalledTimes(1);
});
it("una dirección privada sin sesión muestra solo el acceso de Auth0", async () => {
  window.history.replaceState({}, "", "/#papelera");
  fetchPrueba.mockResolvedValue(respuesta(401));
  render(<App />);
  expect(
    await screen.findByRole("link", { name: "Iniciar sesión" }),
  ).toHaveAttribute("href", "/api/auth/login");
  expect(
    screen.queryByRole("navigation", { name: "Panel del personal" }),
  ).not.toBeInTheDocument();
  expect(fetchPrueba).toHaveBeenCalledTimes(1);
});
it("al recuperar el foco retira el panel si la sesión ha vencido", async () => {
  fetchPrueba
    .mockResolvedValueOnce(
      respuesta(200, { autenticado: true, nombre: "Prueba", rol: "editor" }),
    )
    .mockResolvedValue(respuesta(401));
  render(<App />);
  await screen.findByRole("heading", { name: /Bienvenido/ });
  fireEvent(window, new Event("focus"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Tu sesión ha finalizado",
  );
  expect(
    screen.queryByRole("navigation", { name: "Panel del personal" }),
  ).not.toBeInTheDocument();
});

it("el inicio mantiene la comprobación automática sin un botón manual de sesión", async () => {
  fetchPrueba.mockResolvedValue(
    respuesta(200, { autenticado: true, nombre: "Prueba", rol: "editor" }),
  );
  render(<App />);
  await screen.findByRole("heading", { name: /Bienvenido/ });
  expect(
    screen.queryByRole("button", { name: "Comprobar sesión" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Tu sesión" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Cerrar sesión" }),
  ).toBeInTheDocument();
});
