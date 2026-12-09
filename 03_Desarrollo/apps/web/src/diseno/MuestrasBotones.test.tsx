import { render, screen, fireEvent, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Portal } from "../publico/Portal";
afterEach(() => vi.unstubAllGlobals());
it("abre las cuatro tablas de muestra sin sesión ni peticiones y simula acciones sin modificar noticias", () => {
  window.history.replaceState({}, "", "/#botones");
  const fetchPrueba = vi.fn();
  vi.stubGlobal("fetch", fetchPrueba);
  render(<Portal />);
  expect(
    screen.getByRole("heading", { name: "Acciones claras, filas ordenadas." }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("table")).toHaveLength(4);
  const primera = screen.getAllByRole("table")[0];
  fireEvent.click(within(primera).getByRole("button", { name: /Editar:/ }));
  expect(screen.getByRole("status")).toHaveTextContent(
    "Solo es una demostración",
  );
  expect(
    within(primera).getByRole("button", {
      name: "Enviar a Papelera: La biblioteca abre sus puertas a la comunidad",
    }),
  ).toBeDisabled();
  expect(fetchPrueba).not.toHaveBeenCalled();
  expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex, nofollow",
  );
});
