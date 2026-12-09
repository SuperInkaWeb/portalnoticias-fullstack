import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Usuarios } from "./Usuarios";
import { App } from "../App";
const actividad = vi.fn(),
  accesoRechazado = vi.fn(),
  fetchPrueba = vi.fn<typeof fetch>();
const respuesta = (codigo: number, datos: unknown) =>
  new Response(JSON.stringify(datos), { status: codigo });
const usuario = {
  id_usuario: "u",
  nombre_usuario: "Persona invitada",
  correo: "persona@example.test",
  activo: false,
  rol: { codigo: "editor" },
  invitacion: { estado: "error", vence_en: null },
};
beforeEach(() => {
  fetchPrueba.mockReset();
  vi.stubGlobal("fetch", fetchPrueba);
  window.history.replaceState({}, "", "/");
});
afterEach(() => vi.unstubAllGlobals());
function configurar(disponible = true) {
  fetchPrueba.mockImplementation(async (url, opts) => {
    if (String(url).includes("configuracion-alta"))
      return respuesta(200, {
        disponible,
        pendientes: disponible ? [] : ["AUTH0_M2M_CLIENT_SECRET"],
      });
    if (opts?.method === "POST")
      return respuesta(201, { mensaje: "Auth0 aceptó el envío." });
    return respuesta(200, {
      pagina: 1,
      total: 1,
      total_paginas: 1,
      elementos: [usuario],
    });
  });
}
describe("Alta individual del personal", () => {
  it("muestra cuentas y mantiene deshabilitado el envío sin configuración", async () => {
    configurar(false);
    render(
      <Usuarios actividad={actividad} accesoRechazado={accesoRechazado} />,
    );
    expect(await screen.findByText("Persona invitada")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Enviar invitación" }),
    ).toBeDisabled();
    expect(screen.getByText(/aún no está configurado/)).toBeInTheDocument();
    expect(document.querySelector("input[type=password]")).toBeNull();
  });
  it("envía nombre, correo y perfil sin contraseñas y presenta el resultado real", async () => {
    configurar();
    render(
      <Usuarios actividad={actividad} accesoRechazado={accesoRechazado} />,
    );
    await screen.findByText("Persona invitada");
    fireEvent.change(screen.getByLabelText("Nombre y apellido"), {
      target: { value: "Nueva persona" },
    });
    fireEvent.change(screen.getByLabelText("Correo electrónico"), {
      target: { value: "nueva@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Perfil"), {
      target: { value: "supervisor" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar invitación" }));
    expect(
      await screen.findByText("Auth0 aceptó el envío."),
    ).toBeInTheDocument();
    expect(fetchPrueba).toHaveBeenCalledWith(
      "/api/usuarios/invitaciones",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          nombre_usuario: "Nueva persona",
          correo: "nueva@example.test",
          rol: "supervisor",
        }),
      }),
    );
    expect(screen.getByLabelText("Correo electrónico")).toHaveValue("");
  });
  it("permite reintentar un fallo sobre la misma cuenta", async () => {
    configurar();
    render(
      <Usuarios actividad={actividad} accesoRechazado={accesoRechazado} />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Reintentar envío" }),
    );
    await waitFor(() =>
      expect(fetchPrueba).toHaveBeenCalledWith(
        "/api/usuarios/u/reenviar-invitacion",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });
  it.each(["editor", "supervisor"])(
    "impide que %s consulte datos de Usuarios",
    async (rol) => {
      window.history.replaceState({}, "", "/#usuarios");
      fetchPrueba.mockResolvedValue(
        respuesta(200, { autenticado: true, nombre: "Persona", rol }),
      );
      render(<App />);
      expect(
        await screen.findByRole("heading", { name: "Acceso restringido" }),
      ).toBeInTheDocument();
      expect(
        fetchPrueba.mock.calls.every(
          ([url]) => !String(url).includes("/usuarios"),
        ),
      ).toBe(true);
    },
  );
});
