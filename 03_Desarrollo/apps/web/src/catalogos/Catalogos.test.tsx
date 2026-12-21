import { DialogoCatalogo } from "./DialogoCatalogo";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { Catalogos } from "./Catalogos";

const fetchPrueba = vi.fn<typeof fetch>();
const actividad = vi.fn();
const accesoRechazado = vi.fn();
const respuesta = (status: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status });
const registros = {
  secciones: [
    { id_seccion: "s1", nombre_seccion: "Cultura", orden: 0, activo: true },
  ],
  categorias: [
    {
      id_categoria: "c1",
      id_seccion: "s1",
      nombre_categoria: "Teatro",
      orden: 0,
      activo: true,
    },
  ],
  etiquetas: [
    {
      id_etiqueta: "e1",
      nombre_etiqueta: "Comunidad",
      nombre_normalizado_etiqueta: "comunidad",
      activo: true,
    },
  ],
};

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  fetchPrueba.mockReset();
  actividad.mockReset();
  accesoRechazado.mockReset();
  vi.stubGlobal("fetch", fetchPrueba);
  // jsdom no implementa la API de apertura de los diálogos nativos.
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
  fetchPrueba.mockImplementation(async (url) => {
    const tipo = String(url).split("/").at(-1) as keyof typeof registros;
    return respuesta(200, registros[tipo] ?? []);
  });
});

afterEach(() => vi.unstubAllGlobals());

async function abrirCatalogos() {
  render(<Catalogos actividad={actividad} accesoRechazado={accesoRechazado} />);
  await screen.findByRole("heading", { name: "Cultura" });
}

describe("Administración de catálogos", () => {
  it("solo ofrece eliminar registros inactivos y exige escribir el nombre exacto", async () => {
    fetchPrueba.mockImplementation(async (url, opciones) => {
      if (opciones?.method === "DELETE")
        return respuesta(200, { eliminado: true });
      const tipo = String(url).split("/").at(-1) as keyof typeof registros;
      return respuesta(
        200,
        (registros[tipo] ?? []).map((r) => ({ ...r, activo: false })),
      );
    });
    await abrirCatalogos();
    fireEvent.click(
      screen.getByRole("button", { name: "Eliminar sección Cultura" }),
    );
    const dialogo = screen.getByRole("dialog", { name: "Eliminar sección" });
    const eliminar = within(dialogo).getByRole("button", { name: "Eliminar" });
    expect(eliminar).toBeDisabled();
    fireEvent.change(
      within(dialogo).getByLabelText("Escribe el nombre exacto para confirmar"),
      { target: { value: "cultura" } },
    );
    expect(eliminar).toBeDisabled();
    fireEvent.change(
      within(dialogo).getByLabelText("Escribe el nombre exacto para confirmar"),
      { target: { value: "Cultura" } },
    );
    fireEvent.click(eliminar);
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Cultura" }),
      ).not.toBeInTheDocument(),
    );
    expect(fetchPrueba).toHaveBeenCalledWith(
      "/api/catalogos/secciones/s1",
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({ nombre_confirmacion: "Cultura" }),
      }),
    );
  });
  it("no ofrece eliminar catálogos activos", async () => {
    await abrirCatalogos();
    expect(
      screen.queryByRole("button", { name: /Eliminar/ }),
    ).not.toBeInTheDocument();
  });
  it("conserva el registro y muestra por qué no se pudo eliminar", async () => {
    fetchPrueba.mockImplementation(async (url, opciones) => {
      if (opciones?.method === "DELETE")
        return respuesta(409, {
          message: "Está asociado a noticias y debe conservarse.",
        });
      const tipo = String(url).split("/").at(-1) as keyof typeof registros;
      return respuesta(
        200,
        (registros[tipo] ?? []).map((r) => ({ ...r, activo: false })),
      );
    });
    await abrirCatalogos();
    fireEvent.click(
      screen.getByRole("button", { name: "Eliminar categoría Teatro" }),
    );
    const d = screen.getByRole("dialog", { name: "Eliminar categoría" });
    fireEvent.change(
      within(d).getByLabelText("Escribe el nombre exacto para confirmar"),
      { target: { value: "Teatro" } },
    );
    fireEvent.click(within(d).getByRole("button", { name: "Eliminar" }));
    expect(await within(d).findByRole("alert")).toHaveTextContent(
      "Está asociado a noticias",
    );
    expect(
      screen.getByRole("button", { name: "Editar categoría Teatro" }),
    ).toBeInTheDocument();
  });
  it("protege los datos al cerrar, comunica cambios y devuelve el foco al cancelar", async () => {
    const cambios = vi.fn();
    render(
      <Catalogos
        actividad={actividad}
        accesoRechazado={accesoRechazado}
        cambios={cambios}
      />,
    );
    await screen.findByRole("heading", { name: "Cultura" });
    const origen = screen.getByRole("button", {
      name: "Editar sección Cultura",
    });
    origen.focus();
    fireEvent.click(origen);
    fireEvent.change(screen.getByLabelText("Nombre de la sección"), {
      target: { value: "Cultura comunitaria" },
    });
    expect(cambios).toHaveBeenLastCalledWith(true);
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      fireEvent.click(
        screen.getByRole("button", { name: "Cerrar formulario" }),
      );
      expect(screen.getByLabelText("Nombre de la sección")).toHaveValue(
        "Cultura comunitaria",
      );
      confirmar.mockReturnValue(true);
      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      expect(
        screen.queryByRole("dialog", { name: "Editar sección" }),
      ).not.toBeInTheDocument();
      expect(origen).toHaveFocus();
      expect(cambios).toHaveBeenLastCalledWith(false);
    } finally {
      confirmar.mockRestore();
    }
  });
  it("consulta los tres catálogos administrativos incluyendo registros inactivos", async () => {
    await abrirCatalogos();
    expect(screen.getByText("Teatro")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Etiquetas" }));
    expect(screen.getByText("Comunidad")).toBeInTheDocument();
    expect(fetchPrueba).toHaveBeenCalledTimes(3);
    expect(fetchPrueba).toHaveBeenCalledWith(
      "/api/catalogos/administracion/etiquetas",
      expect.objectContaining({
        credentials: "same-origin",
        cache: "no-store",
      }),
    );
  });

  it.each([
    [
      "sección",
      "secciones",
      "s1",
      "Cultura",
      "Sociedad",
      "id_seccion",
      "nombre_seccion",
    ],
    [
      "categoría",
      "categorias",
      "c1",
      "Teatro",
      "Cine",
      "id_categoria",
      "nombre_categoria",
    ],
    [
      "etiqueta",
      "etiquetas",
      "e1",
      "Comunidad",
      "Educación",
      "id_etiqueta",
      "nombre_etiqueta",
    ],
  ])(
    "crea, edita, desactiva y reactiva una %s mediante la API",
    async (tipo, ruta, id, original, nuevo, campoId, campoNombre) => {
      await abrirCatalogos();
      if (tipo === "etiqueta")
        fireEvent.click(screen.getByRole("button", { name: "Etiquetas" }));
      const base = {
        [campoId]: "nuevo",
        [campoNombre]: nuevo,
        orden: 2,
        activo: true,
        ...(tipo === "categoría" ? { id_seccion: "s1" } : {}),
      };
      fetchPrueba.mockResolvedValueOnce(respuesta(201, base));
      fireEvent.click(
        screen.getByRole("button", {
          name: tipo === "categoría" ? "+ Añadir categoría" : "Crear " + tipo,
        }),
      );
      let formulario = within(
        screen.getByRole("dialog", { name: "Crear " + tipo }),
      );
      fireEvent.change(formulario.getByLabelText("Nombre de la " + tipo), {
        target: { value: nuevo },
      });
      if (tipo !== "etiqueta")
        fireEvent.change(formulario.getByLabelText("Orden"), {
          target: { value: "2" },
        });
      fireEvent.click(formulario.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "Crear " + tipo }),
        ).not.toBeInTheDocument(),
      );
      const datos = {
        [campoNombre]: nuevo,
        ...(tipo !== "etiqueta" ? { orden: 2 } : {}),
        ...(tipo === "categoría" ? { id_seccion: "s1" } : {}),
      };
      expect(fetchPrueba).toHaveBeenLastCalledWith(
        "/api/catalogos/" + ruta,
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify(datos),
        }),
      );
      expect(screen.getByText(nuevo)).toBeInTheDocument();

      fetchPrueba.mockResolvedValueOnce(
        respuesta(200, {
          ...base,
          [campoId]: id,
          [campoNombre]: original + " actualizado",
        }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Editar " + tipo + " " + original }),
      );
      formulario = within(
        screen.getByRole("dialog", { name: "Editar " + tipo }),
      );
      expect(formulario.getByLabelText("Nombre de la " + tipo)).toHaveValue(
        original,
      );
      fireEvent.change(formulario.getByLabelText("Nombre de la " + tipo), {
        target: { value: original + " actualizado" },
      });
      fireEvent.click(formulario.getByRole("button", { name: "Guardar" }));
      await screen.findByText(original + " actualizado");
      const edicion = {
        [campoNombre]: original + " actualizado",
        ...(tipo !== "etiqueta" ? { orden: 0 } : {}),
      };
      expect(fetchPrueba).toHaveBeenLastCalledWith(
        "/api/catalogos/" + ruta + "/" + id,
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify(edicion),
        }),
      );

      for (const [verbo, activo] of [
        ["Desactivar", false],
        ["Reactivar", true],
      ] as const) {
        fetchPrueba.mockResolvedValueOnce(
          respuesta(200, {
            ...base,
            [campoId]: id,
            [campoNombre]: original + " actualizado",
            activo,
          }),
        );
        fireEvent.click(
          screen.getByRole("button", {
            name: verbo + " " + tipo + " " + original + " actualizado",
          }),
        );
        const confirmacion = within(
          screen.getByRole("dialog", { name: verbo + " " + tipo }),
        );
        fireEvent.click(confirmacion.getByRole("button", { name: verbo }));
        await waitFor(() =>
          expect(
            screen.queryByRole("dialog", { name: verbo + " " + tipo }),
          ).not.toBeInTheDocument(),
        );
        expect(fetchPrueba).toHaveBeenLastCalledWith(
          "/api/catalogos/" + ruta + "/" + id,
          expect.objectContaining({
            method: "PATCH",
            body: JSON.stringify({ activo }),
          }),
        );
      }
    },
  );

  it("mantiene las categorías en su sección y bloquea añadir o reactivar en una sección inactiva", async () => {
    fetchPrueba.mockImplementation(async (url) => {
      if (String(url).endsWith("secciones"))
        return respuesta(200, [{ ...registros.secciones[0], activo: false }]);
      if (String(url).endsWith("categorias"))
        return respuesta(200, [{ ...registros.categorias[0], activo: false }]);
      return respuesta(200, []);
    });
    await abrirCatalogos();
    expect(
      screen.getByRole("button", { name: "+ Añadir categoría" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Reactivar categoría Teatro" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Editar categoría Teatro" }),
    ).toBeEnabled();
    expect(
      screen.getByText(/Esta sección y sus categorías/),
    ).toBeInTheDocument();
  });

  it("filtra por categoría sin tildes y muestra un estado vacío recuperable", async () => {
    await abrirCatalogos();
    fireEvent.change(screen.getByLabelText("Buscar sección o categoría"), {
      target: { value: "TEÁTRO" },
    });
    expect(screen.getByText("Teatro")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Estado de sección"), {
      target: { value: "inactivas" },
    });
    expect(
      screen.getByRole("heading", { name: "No hay resultados" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(
      screen.getByRole("heading", { name: "Cultura" }),
    ).toBeInTheDocument();
  });

  it("muestra la ayuda en otra ventana y cancelar no envía cambios", async () => {
    await abrirCatalogos();
    expect(
      screen.queryByRole("button", { name: "Cómo configurar la sección" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Crear sección" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Cómo configurar la sección" }),
    );
    const ayuda = screen.getByRole("dialog", { name: "Cómo configurar la sección" });
    expect(ayuda).toHaveAttribute("open");
    fireEvent.click(within(ayuda).getByRole("button", { name: "Entendido" }));
    expect(ayuda).not.toHaveAttribute("open");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(fetchPrueba).toHaveBeenCalledTimes(3);
  });

  it("conserva el formulario ante nombres duplicados sin añadir un registro falso", async () => {
    await abrirCatalogos();
    fetchPrueba.mockResolvedValueOnce(
      respuesta(409, {
        message: "Ese nombre ya existe en el catálogo correspondiente.",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Crear sección" }));
    fireEvent.change(screen.getByLabelText("Nombre de la sección"), {
      target: { value: "Cultura" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ese nombre ya existe",
    );
    expect(screen.getByLabelText("Nombre de la sección")).toHaveValue(
      "Cultura",
    );
    expect(screen.getAllByRole("article")).toHaveLength(1);
  });

  it("permite reintentar la carga después de un fallo de red", async () => {
    fetchPrueba.mockRejectedValueOnce(new Error("Sin conexión"));
    render(
      <Catalogos actividad={actividad} accesoRechazado={accesoRechazado} />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Volver a intentar" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Cultura" }),
    ).toBeInTheDocument();
  });

  it.each([401, 403])(
    "vuelve a comprobar el acceso al recibir %s al guardar",
    async (codigo) => {
      await abrirCatalogos();
      fetchPrueba.mockResolvedValueOnce(respuesta(codigo, {}));
      fireEvent.click(screen.getByRole("button", { name: "Crear sección" }));
      fireEvent.change(screen.getByLabelText("Nombre de la sección"), {
        target: { value: "Salud" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() => expect(accesoRechazado).toHaveBeenCalledOnce());
      expect(
        screen.queryByText("La sección ha sido creada."),
      ).not.toBeInTheDocument();
    },
  );
});

describe("Acceso al módulo desde el panel", () => {
  it.each(["editor", "supervisor"])(
    "no solicita administración para el perfil %s aunque abra #catalogos",
    async (rol) => {
      window.history.replaceState({}, "", "/#catalogos");
      fetchPrueba.mockResolvedValue(
        respuesta(200, { autenticado: true, nombre: "Prueba", rol }),
      );
      render(<App />);
      await screen.findByRole("heading", { name: "Acceso restringido" });
      expect(
        screen.queryByRole("link", { name: "Catálogos" }),
      ).not.toBeInTheDocument();
      expect(fetchPrueba).toHaveBeenCalledTimes(1);
    },
  );

  it("permite navegar al Superadministrador y vuelve al acceso al vencer su sesión", async () => {
    let vigente = true;
    fetchPrueba.mockImplementation(async (url) => {
      if (url === "/api/auth/sesion")
        return respuesta(vigente ? 200 : 401, {
          autenticado: true,
          nombre: "Prueba",
          rol: "superadmin",
        });
      if (!vigente) return respuesta(401, {});
      return respuesta(
        200,
        registros[String(url).split("/").at(-1) as keyof typeof registros] ??
          [],
      );
    });
    render(<App />);
    expect(
      await screen.findByRole("link", { name: "Catálogos" }),
    ).toHaveAttribute("href", "#catalogos");
    await act(async () => {
      window.location.hash = "#catalogos";
      window.dispatchEvent(new Event("hashchange"));
    });
    await screen.findByRole("heading", { name: "Cultura" });
    fireEvent.click(screen.getByRole("link", { name: "Ir al contenido" }));
    expect(screen.getByRole("main")).toHaveFocus();
    expect(window.location.hash).toBe("#catalogos");
    expect(
      screen.getByRole("heading", { name: "Catálogos" }),
    ).toBeInTheDocument();
    vigente = false;
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Tu sesión ha finalizado",
    );
    expect(
      screen.queryByRole("heading", { name: "Catálogos" }),
    ).not.toBeInTheDocument();
  });
});

it.each(["categoria", "seccion", "etiqueta"] as const)(
  "permite cancelar y cerrar la eliminación de %s sin confirmar el nombre",
  (tipo) => {
    const cerrar = vi.fn();
    render(
      <DialogoCatalogo
        edicion={{
          modo: "eliminar",
          tipo,
          id: "prueba",
          nombre: "Nombre original",
          activo: false,
        }}
        cerrar={cerrar}
        guardado={vi.fn()}
        eliminado={vi.fn()}
        accesoRechazado={vi.fn()}
      />,
    );
    const modal = screen.getByRole("dialog", { name: new RegExp("Eliminar") });
    fireEvent.click(
      within(modal).getByRole("button", { name: "Cerrar formulario" }),
    );
    expect(cerrar).toHaveBeenCalledTimes(1);
    fireEvent.change(
      within(modal).getByLabelText("Escribe el nombre exacto para confirmar"),
      { target: { value: "incompleto" } },
    );
    fireEvent.click(within(modal).getByRole("button", { name: "Cancelar" }));
    expect(cerrar).toHaveBeenCalledTimes(2);
    expect(
      within(modal).getByRole("button", { name: "Eliminar" }),
    ).toBeDisabled();
    expect(fetchPrueba).not.toHaveBeenCalled();
  },
);
