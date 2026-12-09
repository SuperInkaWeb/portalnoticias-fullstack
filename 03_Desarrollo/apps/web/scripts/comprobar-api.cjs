const assert = require("node:assert/strict");
const entrada =
  process.argv.slice(2).filter((valor) => valor !== "--")[0] ??
  "http://localhost:3000";
(async () => {
  const base = new URL(entrada);
  assert(
    ["http:", "https:"].includes(base.protocol) &&
      !base.username &&
      !base.password &&
      !base.search &&
      !base.hash &&
      base.pathname === "/",
    "Indicar solo el origen, por ejemplo http://localhost:3000, sin credenciales.",
  );
  async function consultar(ruta) {
    const r = await fetch(new URL(ruta, base), {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(r.status, 200, "La ruta " + ruta + " debe responder 200.");
    return r;
  }
  assert.deepEqual(await (await consultar("/health")).json(), { status: "ok" });
  console.log("OK: API disponible en /health.");
  const html = await (await consultar("/")).text();
  const modulo = html.match(/<script\b[^>]*\bsrc="([^\"]+)"[^>]*>/i)?.[1];
  assert(
    modulo?.startsWith("/assets/"),
    "Compilar el frontend antes de comprobar su conexión.",
  );
  const recurso = await consultar(modulo);
  assert(
    /javascript/i.test(recurso.headers.get("content-type") ?? ""),
    "El recurso del frontend debe ser JavaScript.",
  );
  console.log(
    "OK: frontend compilado y recurso JavaScript accesibles en el mismo origen.",
  );
  const pagina = await (
    await consultar("/api/publico/noticias?limite=1")
  ).json();
  assert(
    Array.isArray(pagina.elementos) && typeof pagina.total === "number",
    "La API pública debe responder con su listado paginado.",
  );
  console.log("OK: listado público disponible sin iniciar sesión.");
  console.log(
    "Conexión web/API verificada. Esta comprobación no modifica datos.",
  );
})().catch((error) => {
  console.error(
    error instanceof assert.AssertionError
      ? error.message
      : "No se pudo conectar con el portal. Iniciar PostgreSQL y la API y comprobar la dirección.",
  );
  process.exitCode = 1;
});
