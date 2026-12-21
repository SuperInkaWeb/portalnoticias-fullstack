import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AlmacenamientoAdmin, DatosAlmacenamiento } from "./Almacenamiento";
import { respuestaEditorial as respuesta } from "./fixtures-editoriales";
const pedir = vi.fn<typeof fetch>();
const fila = {
  id_usuario: "00000000-0000-4000-8000-000000000001",
  nombre_usuario: "Ana Editor",
  activo: true,
  limite_bytes: 100000000,
  consumo_bytes: 20000000,
  reservado_bytes: 1000000,
  disponible_bytes: 79000000,
  almacenamiento_bytes: 30000000,
  cantidad_imagenes: 4,
  inicio: "2026-12-15T05:00:00Z",
  fin: "2027-01-14T05:00:00Z",
  zona_horaria: "America/Lima",
  proximo_limite: false,
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", pedir);
  pedir.mockImplementation(async url => respuesta(String(url).endsWith('/cloudinary') ? {
    datos: null, desactualizado: true,
  } : {
      pagina: 1,
      total: 1,
      total_paginas: 1,
      elementos: [fila],
      totales: {
        almacenamiento_bytes: 30000000,
        cantidad_imagenes: 4,
        consumo_bytes: 20000000,
        reservado_bytes: 1000000,
      },
    }));
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value: vi.fn(),
  });
});
afterEach(() => vi.unstubAllGlobals());
it("permite alternar a bytes exactos en el resumen de la biblioteca", () => {
  render(<DatosAlmacenamiento saldo={{ ...fila, limite_bytes: 123456789 }} />);
  const control = screen.getByRole("button", { name: "Mostrar bytes exactos" });
  expect(screen.queryByText("123456789 bytes")).not.toBeInTheDocument();
  control.focus();
  expect(control).toHaveFocus();
  fireEvent.click(control);
  expect(control).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("123456789 bytes")).toBeVisible();
  fireEvent.click(control);
  expect(control).toHaveAttribute("aria-pressed", "false");
  expect(screen.queryByText("123456789 bytes")).not.toBeInTheDocument();
});

it("muestra totales y filas en bytes exactos sin modificar cuotas", async () => {
  render(<AlmacenamientoAdmin actividad={vi.fn()} accesoRechazado={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Mostrar bytes exactos" }));
  expect(screen.getByText("Almacenado").parentElement).toHaveTextContent("30000000 bytes");
  expect(within(screen.getByRole("table")).getByText("100000000 bytes")).toBeVisible();
  expect(within(screen.getByRole("table")).queryByText(/Renovación/)).not.toBeInTheDocument();
  expect(pedir.mock.calls.every(([, o]) => o?.method === "GET")).toBe(true);
  expect(await screen.findByText("Uso del proveedor no disponible.")).toBeVisible();
});

it("muestra métricas del proveedor separadas, con excedente y campos ausentes explícitos", async () => {
  const anterior = pedir.getMockImplementation()!;
  pedir.mockImplementation(async (url, opciones) => String(url).endsWith("/cloudinary") ? respuesta({
    datos: {
      plan: "Fixture", consultado_en: fila.inicio, actualizado_en: null,
      almacenamiento: { usado: 120_000_000, limite: 100_000_000 },
      transferencia: { usado: 20, limite: null },
      transformaciones: { usado: null, limite: null },
      creditos: { usado: null, limite: null },
    }, desactualizado: true,
  }) : anterior(url, opciones));
  render(<AlmacenamientoAdmin actividad={vi.fn()} accesoRechazado={vi.fn()} />);
  expect(await screen.findByText("Exceso 20 MB")).toBeVisible();
  expect(screen.getByText(/desactualizado/)).toBeVisible();
  expect(screen.getAllByText("No disponible").length).toBeGreaterThan(0);
  expect(await screen.findByText("Ana Editor")).toBeVisible();
});

it("confirma el nombre y guarda únicamente la cuota sin reiniciar periodo", async () => {
  render(<AlmacenamientoAdmin actividad={vi.fn()} accesoRechazado={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Modificar cuota" }),
  );
  const guardar = screen.getByRole("button", { name: "Guardar cuota" });
  expect(guardar).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Límite en MB"), {
    target: { value: "120" },
  });
  fireEvent.change(screen.getByLabelText(/Escribe el nombre exacto/), {
    target: { value: "Ana Editor" },
  });
  expect(guardar).toBeEnabled();
  fireEvent.click(guardar);
  await waitFor(() =>
    expect(pedir.mock.calls.some(([, o]) => o?.method === "PATCH")).toBe(true),
  );
  const [url, opciones] = pedir.mock.calls.find(
    ([, o]) => o?.method === "PATCH",
  )!;
  expect(url).toContain("/cuota");
  expect(JSON.parse(String(opciones?.body))).toEqual({
    limite_bytes: 120000000,
    confirmacion_nombre: "Ana Editor",
  });
});

async function abrirCuota() {
  const accesoRechazado = vi.fn();
  render(<AlmacenamientoAdmin actividad={vi.fn()} accesoRechazado={accesoRechazado} />);
  const disparador = await screen.findByRole("button", { name: "Modificar cuota" });
  disparador.focus();
  fireEvent.click(disparador);
  return {
    accesoRechazado, disparador,
    campo: screen.getByLabelText("Límite en MB"),
    equivalencia: screen.getByLabelText("Equivalencia exacta en bytes"),
    nombre: screen.getByLabelText(/Escribe el nombre exacto/),
    guardar: screen.getByRole("button", { name: "Guardar cuota" }),
  };
}

it.each([
  ["0", 0], ["0,000001", 1], ["0.000010", 10],
  ["12,345678", 12_345_678], ["100", 100_000_000], ["1000000", 1_000_000_000_000],
])("convierte %s MB y envía %s bytes como número", async (texto, bytes) => {
  const { campo, equivalencia, nombre, guardar } = await abrirCuota();
  fireEvent.change(campo, { target: { value: texto } });
  expect(equivalencia).toHaveValue(String(bytes));
  fireEvent.change(nombre, { target: { value: fila.nombre_usuario } });
  fireEvent.click(guardar);
  await waitFor(() => expect(pedir.mock.calls.find(([, o]) => o?.method === "PATCH")).toBeTruthy());
  const payload = pedir.mock.calls.find(([, o]) => o?.method === "PATCH")?.[1]?.body;
  expect(JSON.parse(String(payload))).toEqual({ limite_bytes: bytes, confirmacion_nombre: fila.nombre_usuario });
});

it.each([
  [0, "0"], [1, "0,000001"], [12_345_678, "12,345678"], [999_999_999_999, "999999,999999"],
])("conserva %s bytes al guardar sin editar", async (bytes, texto) => {
  pedir.mockImplementation(async url => respuesta(String(url).endsWith('/cloudinary') ? {
    datos: null, desactualizado: true,
  } : {
    pagina: 1, total: 1, total_paginas: 1, elementos: [{ ...fila, limite_bytes: bytes }],
    totales: { almacenamiento_bytes: 0, cantidad_imagenes: 0, consumo_bytes: 0, reservado_bytes: 0 },
  }));
  const { campo, nombre, guardar } = await abrirCuota();
  expect(campo).toHaveValue(texto);
  fireEvent.change(nombre, { target: { value: fila.nombre_usuario } });
  fireEvent.click(guardar);
  await waitFor(() => expect(pedir.mock.calls.find(([, o]) => o?.method === "PATCH")).toBeTruthy());
  const payload = pedir.mock.calls.find(([, o]) => o?.method === "PATCH")?.[1]?.body;
  expect(JSON.parse(String(payload)).limite_bytes).toBe(bytes);
});

it("bloquea decimales inválidos y exige el nombre exacto", async () => {
  const { campo, nombre, guardar } = await abrirCuota();
  fireEvent.change(nombre, { target: { value: fila.nombre_usuario } });
  for (const valor of ["1000000,000001", "0,0000001", "1,00.000", "1e2", "-1", ""]) {
    fireEvent.change(campo, { target: { value: valor } });
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(guardar).toBeDisabled();
    fireEvent.click(guardar);
  }
  fireEvent.change(campo, { target: { value: "0" } });
  fireEvent.change(nombre, { target: { value: fila.nombre_usuario + " " } });
  expect(guardar).toBeDisabled();
  expect(pedir.mock.calls.every(([, o]) => o?.method === "GET")).toBe(true);
});

it("conserva la cuota al fallar la red, respeta 403 y devuelve el foco al cancelar", async () => {
  const { campo, nombre, guardar, disparador, accesoRechazado } = await abrirCuota();
  fireEvent.change(campo, { target: { value: "0,000001" } });
  fireEvent.change(nombre, { target: { value: fila.nombre_usuario } });
  pedir.mockRejectedValueOnce(new Error("Sin red"));
  fireEvent.click(guardar);
  await screen.findByRole("alert");
  expect(campo).toHaveValue("0,000001");
  pedir.mockResolvedValueOnce(respuesta({ message: "Acceso denegado" }, 403));
  fireEvent.click(guardar);
  await waitFor(() => expect(accesoRechazado).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(disparador).toHaveFocus();
});
it("cancelar cierra el modal sin modificar la cuota", async () => {
  render(<AlmacenamientoAdmin actividad={vi.fn()} accesoRechazado={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Modificar cuota" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(pedir.mock.calls.every(([, o]) => o?.method === "GET")).toBe(true);
});
