import { routes, type VercelConfig } from "@vercel/config/v1";

function origenHttps(valor: string | undefined): string {
  const url = URL.parse(valor ?? "");
  if (
    !url ||
    url.protocol !== "https:" ||
    (valor !== url.origin && valor !== url.origin + "/") ||
    url.hostname === "portal-noticias-api-demo.onrender.com" ||
    !/^[a-z0-9-]+\.onrender\.com$/.test(url.hostname) ||
    url.port
  ) {
    throw new Error(
      "Configura un origen HTTPS de un servicio Render autorizado.",
    );
  }
  return url.origin;
}

const { APP_ENV, BACKEND_ORIGIN, VERCEL_ENV, VERCEL_GIT_COMMIT_REF } =
  process.env;
if (APP_ENV !== "qa" && APP_ENV !== "produccion") {
  throw new Error(
    "Configura APP_ENV como qa o produccion para el proyecto Vercel.",
  );
}
if (
  APP_ENV === "produccion" &&
  (VERCEL_ENV !== "production" || VERCEL_GIT_COMMIT_REF !== "main")
) {
  throw new Error(
    "El backend de producción solo se admite en despliegues de producción de main.",
  );
}
const origen = origenHttps(BACKEND_ORIGIN);
const autorizado = origenHttps(
  APP_ENV === "qa"
    ? process.env.BACKEND_QA_ORIGIN
    : process.env.BACKEND_PROD_ORIGIN,
);
const otro =
  APP_ENV === "qa"
    ? process.env.BACKEND_PROD_ORIGIN
    : process.env.BACKEND_QA_ORIGIN;
if (origen !== autorizado || (otro && origen === origenHttps(otro))) {
  throw new Error(
    "BACKEND_ORIGIN no coincide con un destino exclusivo del ambiente.",
  );
}

export const config: VercelConfig = {
  framework: "vite",
  git: { deploymentEnabled: { "qa/entrega-diciembre": false } },
  installCommand: "corepack pnpm install --frozen-lockfile --prod=false",
  buildCommand: "corepack pnpm --filter web run build",
  outputDirectory: "apps/web/dist",
  rewrites: [
    routes.rewrite("/api/:path*", `${origen}/api/:path*`),
    routes.rewrite("/health", `${origen}/health`),
  ],
  headers: [
    {
      source: "/api/:path*",
      headers: [{ key: "Cache-Control", value: "no-store" }],
    },
    {
      source: "/(.*)",
      headers: [
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
  ],
};
