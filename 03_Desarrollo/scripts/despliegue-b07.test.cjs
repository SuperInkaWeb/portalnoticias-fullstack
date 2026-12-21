const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { createRequire } = require("node:module");
const { join } = require("node:path");
const test = require("node:test");
const {
  conexionLocal,
  conexionNeon,
  validarRama,
} = require("../apps/api/scripts/destino-postgres.cjs");
const {
  verificarIdentidadAuth0,
} = require("../apps/api/scripts/primer-superadmin.cjs");

const neon = {
  APP_ENV: "qa",
  NEON_HOST_QA: "ep-qa.us-east-1.aws.neon.tech",
  NEON_DATABASE_QA: "portal_qa",
};
const dsn =
  "postgresql://operador:sintetica@ep-qa.us-east-1.aws.neon.tech/portal_qa?sslmode=verify-full";

test("Neon exige destino directo, ambiente, TLS estricto y rama autorizada", () => {
  assert.equal(conexionNeon(dsn, neon), dsn);
  validarRama("qa", "qa/entrega-diciembre");
  validarRama("produccion", "main");
  assert.throws(() => validarRama("produccion", "qa/entrega-diciembre"));
  for (const url of [
    dsn.replace("verify-full", "require"),
    dsn.replace("ep-qa.", "ep-qa-pooler."),
    dsn.replace("ep-qa.", "ep-prod."),
    dsn.replace("/portal_qa", "/portal_prod"),
    dsn + "&host=otro.invalid",
    dsn + "&sslmode=disable",
    dsn + "&sslaccept=accept_invalid_certs",
  ])
    assert.throws(() => conexionNeon(url, neon));
  assert.throws(() =>
    conexionNeon(dsn, { ...neon, NODE_TLS_REJECT_UNAUTHORIZED: "0" }),
  );
  assert.throws(() =>
    conexionNeon(dsn, { ...neon, NEON_HOST_PROD: neon.NEON_HOST_QA }),
  );
  assert.throws(() => conexionNeon(dsn, { ...neon, APP_ENV: "produccion" }));
  assert.match(conexionLocal("postgresql://localhost/portal"), /localhost/);
  assert.throws(() =>
    conexionLocal("postgresql://localhost/portal?host=otro.invalid"),
  );
});

const identidad = {
  nombre: "Persona de prueba",
  correo: "cuenta@prueba.invalid",
  emisor: "https://tenant-qa.us.auth0.com/",
  sujeto: "auth0|sintetico",
  conexion: "Prueba",
};
const auth0 = {
  AUTH0_ISSUER_BASE_URL: identidad.emisor,
  B07_AUTH0_CLIENT_ID: "local",
  B07_AUTH0_CLIENT_SECRET: "simulado",
};
const perfil = {
  user_id: identidad.sujeto,
  email: identidad.correo,
  email_verified: true,
  identities: [
    { provider: "auth0", user_id: "sintetico", connection: "Prueba" },
  ],
};

test("Auth0 se consulta en el tenant autorizado mediante el sujeto exacto", async () => {
  const llamadas = [];
  await verificarIdentidadAuth0(identidad, auth0, async (url, opciones) => {
    llamadas.push([url, opciones]);
    if (url.endsWith("oauth/token"))
      return Response.json({ access_token: "simulado" });
    return Response.json(perfil);
  });
  assert.equal(llamadas[0][0], identidad.emisor + "oauth/token");
  assert.equal(
    JSON.parse(llamadas[0][1].body).audience,
    identidad.emisor + "api/v2/",
  );
  assert.equal(
    llamadas[1][0],
    identidad.emisor + "api/v2/users/auth0%7Csintetico",
  );
  assert.equal(llamadas[1][1].redirect, "error");
});

test("Auth0 rechaza tenant, correo, verificación, bloqueo, sujeto o conexión incorrectos", async () => {
  await assert.rejects(
    verificarIdentidadAuth0(
      { ...identidad, emisor: "https://otro.auth0.com/" },
      auth0,
      () => assert.fail("No debe contactar otro tenant"),
    ),
    /emisor/,
  );
  for (const cambio of [
    { user_id: "auth0|otro" },
    { email_verified: false },
    { blocked: true },
    { email: "otra@prueba.invalid" },
    { identities: [{ ...perfil.identities[0], connection: "Otra" }] },
    { identities: [{ ...perfil.identities[0], user_id: "otro" }] },
  ]) {
    await assert.rejects(
      verificarIdentidadAuth0(identidad, auth0, async (url) =>
        url.endsWith("oauth/token")
          ? Response.json({ access_token: "simulado" })
          : Response.json({ ...perfil, ...cambio }),
      ),
      /identidad autorizada/,
    );
  }
});

const qa = {
  APP_ENV: "qa",
  BACKEND_ORIGIN: "https://api-qa.onrender.com",
  BACKEND_QA_ORIGIN: "https://api-qa.onrender.com",
};
const prod = {
  APP_ENV: "produccion",
  BACKEND_ORIGIN: "https://api-prod.onrender.com",
  BACKEND_PROD_ORIGIN: "https://api-prod.onrender.com",
  VERCEL_ENV: "production",
  VERCEL_GIT_COMMIT_REF: "main",
};
function configuracion(env) {
  const carpeta = join(__dirname, "..");
  return spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      "import {config} from './vercel.ts'; console.log(JSON.stringify(config));",
    ],
    {
      cwd: carpeta,
      env: { SystemRoot: process.env.SystemRoot, ...env },
      encoding: "utf8",
    },
  );
}

test("Vercel reenvía API, callback y health por el origen correcto y conserva cabeceras y exclusión QA", () => {
  for (const ambiente of [qa, prod]) {
    const resultado = configuracion(ambiente);
    assert.equal(resultado.status, 0, resultado.stderr);
    const config = JSON.parse(resultado.stdout);
    assert.deepEqual(config.rewrites, [
      {
        source: "/api/:path*",
        destination: ambiente.BACKEND_ORIGIN + "/api/:path*",
      },
      { source: "/health", destination: ambiente.BACKEND_ORIGIN + "/health" },
    ]);
    // Validate the generated rules with the routing engine used by the SDK.
    const requireVercel = createRequire(require.resolve("@vercel/config/v1"));
    const { getTransformedRoutes } = requireVercel("@vercel/routing-utils");
    const rutas = getTransformedRoutes(config);
    assert.equal(rutas.error, null);
    const api = rutas.routes.find((ruta) => ruta.dest?.endsWith("/api/$1"));
    const health = rutas.routes.find((ruta) => ruta.dest?.endsWith("/health"));
    assert.ok(api);
    assert.equal(api.dest, ambiente.BACKEND_ORIGIN + "/api/$1");
    assert.equal(new RegExp(api.src).exec("/api/auth/callback")[1], "auth/callback");
    assert.equal(new RegExp(api.src).test("/health"), false);
    assert.ok(health);
    assert.equal(health.dest, ambiente.BACKEND_ORIGIN + "/health");
    assert.equal(new RegExp(health.src).test("/health"), true);
    assert.equal(config.git.deploymentEnabled["qa/entrega-diciembre"], false);
    assert.equal(config.headers[0].headers[0].value, "no-store");
    assert.equal(
      config.headers[1].headers[0].value,
      "strict-origin-when-cross-origin",
    );
  }
});

test("Vercel rechaza backend vacío, demo, no HTTPS, rutas y cruces de ambiente", () => {
  for (const valor of [
    "",
    "http://api-qa.onrender.com",
    "https://api-qa.onrender.com/path",
    "https://cuenta@api-qa.onrender.com",
    "https://api-prod.onrender.com",
    "https://portal-noticias-api-demo.onrender.com",
  ]) {
    assert.notEqual(configuracion({ ...qa, BACKEND_ORIGIN: valor }).status, 0);
  }
  assert.notEqual(configuracion({ ...prod, VERCEL_ENV: "preview" }).status, 0);
  assert.notEqual(
    configuracion({ ...prod, VERCEL_GIT_COMMIT_REF: "qa/entrega-diciembre" })
      .status,
    0,
  );
  assert.notEqual(
    configuracion({ ...qa, BACKEND_PROD_ORIGIN: qa.BACKEND_ORIGIN }).status,
    0,
  );
});
