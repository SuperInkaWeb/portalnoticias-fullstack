import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { IndicadorActualizacion } from "./IndicadorActualizacion";
afterEach(() => vi.useRealTimers());
it("muestra el aviso al superar un segundo y lo oculta al completar", () => {
  vi.useFakeTimers();
  const { rerender } = render(
    <IndicadorActualizacion cargando mensaje="Actualizando…" />,
  );
  act(() => vi.advanceTimersByTime(999));
  expect(screen.queryByText("Actualizando…")).not.toBeInTheDocument();
  act(() => vi.advanceTimersByTime(2));
  expect(screen.getByText("Actualizando…")).toBeInTheDocument();
  rerender(<IndicadorActualizacion cargando={false} mensaje="Actualizando…" />);
  expect(screen.queryByText("Actualizando…")).not.toBeInTheDocument();
});
it("cancela el aviso si la respuesta llega antes y reinicia la espera", () => {
  vi.useFakeTimers();
  const { rerender } = render(
    <IndicadorActualizacion cargando mensaje="Actualizando…" />,
  );
  act(() => vi.advanceTimersByTime(500));
  rerender(<IndicadorActualizacion cargando={false} mensaje="Actualizando…" />);
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.queryByText("Actualizando…")).not.toBeInTheDocument();
  rerender(<IndicadorActualizacion cargando mensaje="Actualizando…" />);
  act(() => vi.advanceTimersByTime(999));
  expect(screen.queryByText("Actualizando…")).not.toBeInTheDocument();
});
