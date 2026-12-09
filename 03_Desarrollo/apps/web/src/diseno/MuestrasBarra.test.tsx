import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Portal } from "../publico/Portal";

afterEach(() => vi.unstubAllGlobals());
it("compara tres barras interactivas sin consultar datos ni cerrar sesiones reales", () => {
  window.history.replaceState({}, "", "/#barra-lateral");
  const peticiones = vi.fn();
  vi.stubGlobal("fetch", peticiones);
  render(<Portal />);
  expect(
    screen.getByRole("heading", { name: "Una barra más ligera." }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("navigation")).toHaveLength(3);
  const primero = screen.getByRole("region", {
    name: "01. Línea fina y esquinas suaves",
  });
  const compactar = within(primero).getByRole("button", {
    name: "Compactar 01. Línea fina y esquinas suaves",
  });
  fireEvent.click(compactar);
  expect(
    within(primero).getByRole("button", {
      name: "Expandir 01. Línea fina y esquinas suaves",
    }),
  ).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(
    within(primero).getByRole("button", { name: "Biblioteca de imágenes" }),
  );
  expect(
    within(primero).getByRole("heading", { name: "Biblioteca de imágenes" }),
  ).toBeInTheDocument();
  fireEvent.click(
    within(primero).getByRole("button", { name: "Cerrar sesión" }),
  );
  expect(
    within(primero).getByRole("heading", {
      name: "Cerrar sesión (simulación)",
    }),
  ).toBeInTheDocument();
  expect(peticiones).not.toHaveBeenCalled();
  expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex, nofollow",
  );
});
