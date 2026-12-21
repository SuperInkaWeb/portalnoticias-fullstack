import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ImportacionInstitucional } from "./ImportacionInstitucional";

afterEach(() => vi.unstubAllGlobals());
it("requiere validar el manifiesto y escribir la confirmación antes de publicar", async () => {
  const respuesta = {
    digest: "a".repeat(64),
    preparadas: 14,
    insertadas: 0,
    existentes: 0,
    responsable: "Administrador sintético",
  };
  const fetchPrueba = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      new Response(JSON.stringify(respuesta), { status: 201 }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ ...respuesta, insertadas: 14 }), {
        status: 201,
      }),
    );
  vi.stubGlobal("fetch", fetchPrueba);
  const completar = vi.fn();
  render(
    <ImportacionInstitucional
      actividad={vi.fn()}
      accesoRechazado={vi.fn()}
      completar={completar}
    />,
  );
  fireEvent.click(screen.getByText("Importar noticias institucionales"));
  const manifiesto = { version: 1, articulos: [] };
  const archivo = new File([JSON.stringify(manifiesto)], "sintetico.json", {
    type: "application/json",
  });
  Object.defineProperty(archivo, "text", {
    value: async () => JSON.stringify(manifiesto),
  });
  fireEvent.change(screen.getByLabelText("Manifiesto privado JSON"), {
    target: { files: [archivo] },
  });
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Validar manifiesto" }),
    ).toBeEnabled(),
  );
  expect(fetchPrueba).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Quitar archivo" }));
  expect(screen.getByRole("button", { name: "Validar manifiesto" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Manifiesto privado JSON"), { target: { files: [archivo] } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Validar manifiesto" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Validar manifiesto" }));
  const publicar = await screen.findByRole("button", {
    name: "Importar y publicar",
  });
  expect(
    screen.getByText(/Responsable Administrador sintético/),
  ).toBeInTheDocument();
  expect(publicar).toBeDisabled();
  fireEvent.change(
    screen.getByLabelText("Escribe PUBLICAR 14 NOTICIAS para confirmar"),
    { target: { value: "PUBLICAR 14 NOTICIAS" } },
  );
  fireEvent.click(publicar);
  await waitFor(() => expect(completar).toHaveBeenCalledOnce());
  expect(fetchPrueba).toHaveBeenLastCalledWith(
    "/api/administracion/importacion-institucional/importar",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        manifiesto,
        digest: respuesta.digest,
        confirmacion: "PUBLICAR 14 NOTICIAS",
      }),
    }),
  );
});
