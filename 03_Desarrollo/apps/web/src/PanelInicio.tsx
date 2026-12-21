import type { Rol } from "./sesion";

const trazos: Record<string, string> = {
  inicio:
    "m3 10 7.7-6.5a2 2 0 0 1 2.6 0L21 10M5 9v10a2 2 0 0 0 2 2h3v-7h4v7h3a2 2 0 0 0 2-2V9",
  temas:
    "M8 3h7l4 4v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM14 3v5h5M9 12h7M9 16h5M3 8v10",
  nueva: "M12 6v12M6 12h12",
  almacenamiento: "M4 6c0-2 3.6-3 8-3s8 1 8 3-3.6 3-8 3-8-1-8-3ZM4 6v12c0 2 3.6 3 8 3s8-1 8-3V6M4 12c0 2 3.6 3 8 3s8-1 8-3",
  imagenes:
    "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4ZM4 17l5-5a2 2 0 0 1 3 0l3 3 2-2a2 2 0 0 1 3 0M8 8h.01",
  revision:
    "M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M10 2h4a1 1 0 0 1 1 1v3H9V3a1 1 0 0 1 1-1ZM8 14l3 3 5-6",
  usuarios:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  publicidad: "M4 5h16v14H4zM7 9h10M7 13h6M7 16h3",
  perfil: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21v-2a8 8 0 0 1 16 0v2",
  avisos: "M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 20a2 2 0 0 0 4 0",
  catalogos:
    "M5 3h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM16 3h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM5 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2ZM16 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Z",
  publico:
    "M8 3h10a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V9M7 3v14M11 8h6M11 12h6M11 16h4",
  salir: "M10 4H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h3M10 12h10M16 8l4 4-4 4",
  papelera:
    "M4 6h16M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 6l.8 13a2 2 0 0 0 2 2h6.4a2 2 0 0 0 2-2L18 6M10 10v7M14 10v7",
  navegar: "M4 6h16M4 12h16M4 18h16",
  menu: "M9 4v16M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2",
};
export function IconoPanel({ tipo }: { tipo: string }) {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={trazos[tipo] ?? trazos.inicio} />
    </svg>
  );
}

export function Dashboard({ rol }: { rol: Rol }) {
  const accesos =
    rol === "editor"
      ? [
          [
            "temas",
            "Mis temas",
            "Retoma una noticia y consulta su revisión y publicación.",
            "#mis-temas",
          ],
          [
            "nueva",
            "Nueva noticia",
            "Prepara un borrador con sus firmas, contenido e imágenes.",
            "#nueva-noticia",
          ],
          [
            "imagenes",
            "Biblioteca de imágenes",
            "Sube o reutiliza imágenes con sus créditos.",
            "#biblioteca",
          ],
        ]
      : rol === "supervisor"
        ? [
            [
              "revision",
              "Bandeja de revisión",
              "Consulta propuestas, revisa versiones y registra tu decisión editorial.",
              "#revision",
            ],
          ]
        : [
            [
              "usuarios",
              "Usuarios",
              "Invita al personal y consulta su acceso al panel.",
              "#usuarios",
            ],
            [
              "catalogos",
              "Catálogos",
              "Organiza secciones, categorías y etiquetas del portal.",
              "#catalogos",
            ],
          ];
  return (
    <section className="dashboard-panel" aria-labelledby="titulo-dashboard">
      <h2 id="titulo-dashboard">Tu jornada</h2>
      <div className="accesos-dashboard">
        {accesos.map(([icono, titulo, descripcion, href]) => (
          <a href={href} key={href}>
            <IconoPanel tipo={icono} />
            <strong>{titulo}</strong>
            <span>{descripcion}</span>
            <span className="abrir-dashboard">Abrir →</span>
          </a>
        ))}
      </div>
    </section>
  );
}
