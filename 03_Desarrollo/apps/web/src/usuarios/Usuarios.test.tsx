import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Usuarios } from "./Usuarios";
import { ModificarUsuario } from "./ModificarUsuario";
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
  fetchPrueba.mockReset();
  vi.stubGlobal("fetch", fetchPrueba);
  window.history.replaceState({}, "", "/");
});
afterEach(() => vi.unstubAllGlobals());
it("distingue la eliminación exclusivamente local de la eliminación externa y exige confirmación propia", () => {
  const operar = vi.fn();
  render(<ModificarUsuario usuario={{ ...usuario, invitacion: { estado: "cancelada" } }}
    supervisores={[]} ocupado={false} error="" estado="Invitación cancelada" perfil="Editor"
    pendiente={vi.fn()} cerrar={vi.fn()} guardar={vi.fn()} operar={operar} />);
  fireEvent.click(screen.getByRole("button", { name: "Eliminar solo en SUPERINKA" }));
  expect(screen.getByText("Se libera el correo en SUPERINKA; su cuenta de Auth0 no cambia.")).toBeInTheDocument();
  const confirmar = screen.getByRole("button", { name: "Confirmar eliminación local" });
  expect(confirmar).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Escribe ELIMINAR SOLO EN SUPERINKA para confirmar"), { target: { value: "ELIMINAR INVITACIÓN" } });
  expect(confirmar).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Escribe ELIMINAR SOLO EN SUPERINKA para confirmar"), { target: { value: "ELIMINAR SOLO EN SUPERINKA" } });
  fireEvent.click(confirmar);
  expect(operar).toHaveBeenCalledWith("invitacion-local", "DELETE", { confirmacion: "ELIMINAR SOLO EN SUPERINKA" });
  fireEvent.click(screen.getByRole("button", { name: "Eliminar invitación y cuenta de Auth0" }));
  expect(screen.getByRole("button", { name: "Eliminar definitivamente" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Escribe ELIMINAR INVITACIÓN para confirmar"), { target: { value: "ELIMINAR INVITACIÓN" } });
  fireEvent.click(screen.getByRole("button", { name: "Eliminar definitivamente" }));
  expect(operar).toHaveBeenLastCalledWith("invitacion", "DELETE", { confirmacion: "ELIMINAR INVITACIÓN" });
});
it.each(["pendiente", "activada", "enviada", "error"])("oculta la eliminación exclusivamente local si la invitación está %s", estado => {
  render(<ModificarUsuario usuario={{ ...usuario, invitacion: { estado } }}
    supervisores={[]} ocupado={false} error="" estado={estado} perfil="Editor"
    pendiente={vi.fn()} cerrar={vi.fn()} guardar={vi.fn()} operar={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Eliminar solo en SUPERINKA" })).not.toBeInTheDocument();
});
function configurar(disponible = true) {
  fetchPrueba.mockImplementation(async (url, opts) => {
    if (String(url).endsWith("usuarios/supervisores"))
      return respuesta(200, [
        { id_usuario: "sup", nombre_usuario: "Supervisora María" },
      ]);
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

it("asigna un único Supervisor al Editor desde Usuarios", async () => {
  configurar();
  render(<Usuarios actividad={actividad} accesoRechazado={accesoRechazado} />);
  fireEvent.click(await screen.findByRole("button", { name: "Modificar" }));
  const selector = screen.getByRole("combobox", {
    name: "Supervisor asignado",
  });
  fireEvent.change(selector, { target: { value: "sup" } });
  expect(
    fetchPrueba.mock.calls.some(([, opts]) => opts?.method === "PATCH"),
  ).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() =>
    expect(
      fetchPrueba.mock.calls.some(
        ([url, opts]) =>
          String(url).endsWith("usuarios/u/perfil") &&
          opts?.method === "PATCH" &&
          String(opts.body).includes('"id_supervisor":"sup"'),
      ),
    ).toBe(true),
  );
});

it("edita los datos de una invitación pendiente sin gestionar contraseñas", async () => {
  configurar();
  render(<Usuarios actividad={actividad} accesoRechazado={accesoRechazado} />);
  fireEvent.click(await screen.findByRole("button", { name: "Modificar" }));
  const modal = screen.getByRole("dialog", { name: "Modificar usuario" });
  fireEvent.change(within(modal).getByLabelText("Nombre y apellido"), { target: { value: "Nombre corregido" } });
  fireEvent.change(within(modal).getByLabelText("Correo electrónico"), { target: { value: "nuevo@example.test" } });
  fireEvent.click(within(modal).getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(fetchPrueba).toHaveBeenCalledWith("/api/usuarios/u/invitacion", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ nombre_usuario: "Nombre corregido", correo: "nuevo@example.test", id_supervisor: null }) })));
});

it("cancelar modificación conserva la asignación y no envía cambios", async () => {
  configurar();
  render(<Usuarios actividad={actividad} accesoRechazado={accesoRechazado} />);
  fireEvent.click(await screen.findByRole("button", { name: "Modificar" }));
  const modal = screen.getByRole("dialog", { name: "Modificar usuario" });
  fireEvent.change(
    within(modal).getByRole("combobox", { name: "Supervisor asignado" }),
    { target: { value: "sup" } },
  );
  fireEvent.click(within(modal).getByRole("button", { name: "Cancelar" }));
  expect(
    screen.queryByRole("dialog", { name: "Modificar usuario" }),
  ).not.toBeInTheDocument();
  expect(
    fetchPrueba.mock.calls.some(([, opts]) => opts?.method === "PATCH"),
  ).toBe(false);
});

it("cambia a Supervisor únicamente al guardar y oculta la asignación de equipo", async () => {
  configurar();
  render(<Usuarios actividad={actividad} accesoRechazado={accesoRechazado} />);
  fireEvent.click(await screen.findByRole("button", { name: "Modificar" }));
  const modal = screen.getByRole("dialog", { name: "Modificar usuario" });
  fireEvent.change(within(modal).getByRole("combobox", { name: "Perfil del usuario" }), { target: { value: "supervisor" } });
  expect(within(modal).queryByRole("combobox", { name: "Supervisor asignado" })).not.toBeInTheDocument();
  expect(fetchPrueba.mock.calls.some(([, opts]) => opts?.method === "PATCH")).toBe(false);
  fireEvent.click(within(modal).getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(fetchPrueba.mock.calls.some(([url, opts]) => String(url).endsWith("usuarios/u/perfil") && opts?.method === "PATCH" && opts.body === JSON.stringify({ rol: "supervisor" }))).toBe(true));
});
