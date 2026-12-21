import { describe, expect, it } from "vitest";
import { comprobarRutaPanel } from "./rutas-panel";
import type { Rol } from "./sesion";

const id = "12345678-1234-1234-1234-123456789abc";
describe("Rutas del panel por rol", () => {
  const rutas: [Rol, string][] = [
    ["editor", "#mis-temas"],
    ["editor", "#nueva-noticia"],
    ["editor", "#biblioteca"],
    ["editor", "#papelera"],
    ["editor", `#papelera/${id}`],
    ["editor", `#noticia/${id}`],
    ["editor", `#vista-previa/${id}`],
    ["supervisor", "#revision"],
    ["supervisor", `#revision/${id}`],
    ["superadmin", "#catalogos"],
    ["superadmin", "#usuarios"],
    ["superadmin", "#publicaciones"],
    ["superadmin", "#papelera-publicaciones"],
  ];
  it.each(rutas)("limita %s a su ruta %s", (propietario, ruta) => {
    for (const rol of ["editor", "supervisor", "superadmin"] as const)
      expect(comprobarRutaPanel(ruta, rol)).toBe(
        rol === propietario ||
          (rol === "superadmin" && propietario === "supervisor")
          ? "permitida"
          : "denegada",
      );
  });
  it.each(["", "#", "#personal", "#inicio"])(
    "comparte el inicio %s entre los tres perfiles",
    (ruta) => {
      for (const rol of ["editor", "supervisor", "superadmin"] as const)
        expect(comprobarRutaPanel(ruta, rol)).toBe("inicio");
    },
  );
  it.each([
    "#inventada",
    "#noticia/no-es-uuid",
    "#catalogos/otro",
    "#papelera/../../catalogos",
    "#noticia/------------------------------------",
  ])("rechaza direcciones inválidas: %s", (ruta) => {
    expect(comprobarRutaPanel(ruta, "editor")).toBe("inexistente");
  });
});

it("reserva almacenamiento al Superadministrador", () => {
  expect(comprobarRutaPanel("#almacenamiento", "superadmin")).toBe("permitida");
  expect(comprobarRutaPanel("#almacenamiento", "editor")).toBe("denegada");
  expect(comprobarRutaPanel("#almacenamiento", "supervisor")).toBe("denegada");
});
