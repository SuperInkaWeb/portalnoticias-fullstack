import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { BibliotecaImagenes } from "./BibliotecaImagenes";
import { ImagenesNoticia } from "./ImagenesNoticia";
import type { Recurso, Uso } from "./modelos";
import { respuestaEditorial as respuesta } from "./fixtures-editoriales";
const recurso: Recurso = {
  id_recurso_multimedia: "r1",
  tipo: "imagen",
  proveedor: "cloudinary",
  ubicacion: "https://res.cloudinary.com/demo/image/upload/foto.jpg",
  identificador_externo: "foto",
  credito_origen: "Ana Fotografía",
  ancho_px: 1600,
  alto_px: 900,
  tamano_bytes: 30000,
};
const uso = (funcion = "portada"): Uso => ({
  id_recurso_multimedia: "r1",
  funcion,
  orden: funcion === "galeria" ? 1 : null,
  texto_alternativo: "Vecinos en la feria",
  credito: "Ana Fotografía",
  pie: "Una jornada cultural",
  recurso,
});
const fetchPrueba = vi.fn<typeof fetch>();
const actividad = vi.fn();
const accesoRechazado = vi.fn();
const cambios = vi.fn();
const procesando = vi.fn();
const guardado = vi.fn();
beforeEach(() => {
  fetchPrueba.mockReset();
  cambios.mockReset();
  guardado.mockReset();
  accesoRechazado.mockReset();
  vi.stubGlobal("fetch", fetchPrueba);
  fetchPrueba.mockImplementation(async (url) =>
    String(url).includes("multimedia/almacenamiento")
      ? respuesta({
          limite_bytes: 100000000,
          consumo_bytes: 0,
          reservado_bytes: 0,
          disponible_bytes: 100000000,
          almacenamiento_bytes: 30000,
          cantidad_imagenes: 1,
          inicio: "2026-12-15T00:00:00Z",
          fin: "2027-01-14T00:00:00Z",
        })
      : respuesta({
          pagina: 1,
          total: 1,
          total_paginas: 1,
          elementos: [recurso],
        }),
  );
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
describe("Biblioteca e imágenes de versiones", () => {
  it("guarda las imágenes desde la barra externa sin anidar formularios ni duplicar acciones", async () => {
    render(
      <>
        <button type="submit" form="imagenes-v1">
          Guardar imágenes externas
        </button>
        <ImagenesNoticia
          idNoticia="n1"
          idVersion="v1"
          usos={[uso()]}
          formato="nota"
          bloqueado={false}
          accionesExternas
          cambios={cambios}
          procesando={procesando}
          guardado={guardado}
          actividad={actividad}
          accesoRechazado={accesoRechazado}
        />
      </>,
    );
    fireEvent.change(screen.getByLabelText(/Texto alternativo/), {
      target: { value: "Vecinos reunidos en la plaza" },
    });
    fetchPrueba.mockResolvedValueOnce(respuesta({ imagenes: [uso()] }));
    fireEvent.click(
      screen.getByRole("button", { name: "Guardar imágenes externas" }),
    );
    await waitFor(() => expect(guardado).toHaveBeenCalledOnce());
    expect(fetchPrueba.mock.calls[0][1]?.method).toBe("PUT");
    expect(
      JSON.parse(String(fetchPrueba.mock.calls[0][1]?.body)).imagenes[0]
        .texto_alternativo,
    ).toBe("Vecinos reunidos en la plaza");
    expect(
      screen.queryByRole("button", { name: "Guardar imágenes" }),
    ).not.toBeInTheDocument();
  });
  it("consulta la biblioteca personal y selecciona sin subir otra copia", async () => {
    const seleccionar = vi.fn();
    render(
      <BibliotecaImagenes
        actividad={actividad}
        accesoRechazado={accesoRechazado}
        seleccionar={seleccionar}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Seleccionar imagen Ana Fotografía",
      }),
    );
    expect(seleccionar).toHaveBeenCalledWith(recurso);
    expect(fetchPrueba).toHaveBeenCalledTimes(2);
    expect(
      fetchPrueba.mock.calls.every(
        ([url]) => !String(url).endsWith("/multimedia/imagenes"),
      ),
    ).toBe(true);
  });
  it("abre el mismo modal de carga desde la biblioteca", async () => {
    render(
      <BibliotecaImagenes
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    await screen.findByText("Ana Fotografía");
    fireEvent.click(screen.getByRole("button", { name: "Añadir imagen" }));
    expect(
      screen.getByRole("dialog", { name: "Añadir imagen" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Archivo de imagen")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(
      screen.queryByRole("dialog", { name: "Añadir imagen" }),
    ).not.toBeInTheDocument();
  });
  it("guarda metadatos editoriales por versión, conservando el archivo de biblioteca", async () => {
    render(
      <ImagenesNoticia
        idNoticia="n1"
        idVersion="v1"
        usos={[uso()]}
        formato="nota"
        bloqueado={false}
        cambios={cambios}
        procesando={procesando}
        guardado={guardado}
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    fireEvent.change(screen.getByLabelText("Texto alternativo"), {
      target: { value: "Artesanos trabajando" },
    });
    fetchPrueba.mockResolvedValueOnce(
      respuesta({
        imagenes: [{ ...uso(), texto_alternativo: "Artesanos trabajando" }],
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar imágenes" }));
    await screen.findByText(/Imágenes guardadas en esta versión/);
    expect(fetchPrueba).toHaveBeenLastCalledWith(
      "/api/noticias/n1/versiones/v1/imagenes",
      expect.objectContaining({ method: "PUT" }),
    );
    const datos = JSON.parse(String(fetchPrueba.mock.calls.at(-1)?.[1]?.body));
    expect(datos.imagenes[0]).toMatchObject({
      id_recurso_multimedia: "r1",
      texto_alternativo: "Artesanos trabajando",
      credito: "Ana Fotografía",
      funcion: "portada",
    });
    expect(guardado).toHaveBeenCalled();
  });
  it("quitar envía una selección vacía sin borrar archivos", async () => {
    render(
      <ImagenesNoticia
        idNoticia="n1"
        idVersion="v1"
        usos={[uso()]}
        formato="nota"
        bloqueado={false}
        cambios={cambios}
        procesando={procesando}
        guardado={guardado}
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Quitar imagen 1" }));
    fetchPrueba.mockResolvedValueOnce(respuesta({ imagenes: [] }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar imágenes" }));
    await screen.findByText(/Imágenes guardadas/);
    expect(fetchPrueba.mock.calls[0][1]?.body).toBe('{"imagenes":[]}');
    expect(fetchPrueba.mock.calls[0][1]?.method).toBe("PUT");
  });
  it("ordena la galería y conserva cambios cuando falla el servidor", async () => {
    const segundo = {
      ...uso("galeria"),
      id_recurso_multimedia: "r2",
      orden: 2,
      recurso: { ...recurso, id_recurso_multimedia: "r2" },
    };
    render(
      <ImagenesNoticia
        idNoticia="n1"
        idVersion="v1"
        usos={[uso("galeria"), segundo]}
        formato="galeria"
        bloqueado={false}
        cambios={cambios}
        procesando={procesando}
        guardado={guardado}
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Bajar imagen 1" }));
    fetchPrueba.mockResolvedValueOnce(
      respuesta({ message: "La versión ya no está disponible." }, 409),
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar imágenes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "ya no está disponible",
    );
    const datos = JSON.parse(String(fetchPrueba.mock.calls.at(-1)?.[1]?.body));
    expect(
      datos.imagenes.map(
        (i: { id_recurso_multimedia: string; orden: number }) => [
          i.id_recurso_multimedia,
          i.orden,
        ],
      ),
    ).toEqual([
      ["r2", 1],
      ["r1", 2],
    ]);
    expect(cambios).toHaveBeenLastCalledWith(true);
  });
  it("selecciona desde la biblioteca y exige metadatos antes de asociar", async () => {
    render(
      <ImagenesNoticia
        idNoticia="n1"
        idVersion="v1"
        usos={[]}
        formato="nota"
        bloqueado={false}
        cambios={cambios}
        procesando={procesando}
        guardado={guardado}
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Seleccionar de biblioteca" }),
    );
    const ventana = await screen.findByRole("dialog", {
      name: "Seleccionar imagen de biblioteca",
    });
    fireEvent.click(
      await within(ventana).findByRole("button", {
        name: "Seleccionar imagen Ana Fotografía",
      }),
    );
    expect(screen.getByLabelText("Crédito editorial")).toHaveValue(
      "Ana Fotografía",
    );
    expect(screen.getByLabelText("Texto alternativo")).toHaveValue("");
    expect(
      screen.queryByRole("dialog", {
        name: "Seleccionar imagen de biblioteca",
      }),
    ).not.toBeInTheDocument();
  });
  it("comprueba de nuevo el acceso al vencer la sesión", async () => {
    fetchPrueba.mockResolvedValueOnce(respuesta({}, 401));
    render(
      <BibliotecaImagenes
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />,
    );
    await waitFor(() => expect(accesoRechazado).toHaveBeenCalled());
  });
});
