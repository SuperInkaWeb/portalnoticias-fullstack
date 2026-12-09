import type { Noticia } from "./modelos";
import { mostrarFechaEditorial } from "./propuesta";
const nombres: Record<string, string> = {
  sin_publicar: "Sin publicar",
  programada: "Programada",
  publicada: "Publicada",
  despublicada: "Despublicada",
  expirada: "Expirada",
};
const explicaciones: Record<string, string> = {
  sin_publicar: "La noticia todavía no tiene una versión pública.",
  programada:
    "Tiene una publicación autorizada pendiente. El servidor la ejecutará al llegar el horario, mientras esté vigente.",
  publicada:
    "La versión aprobada está publicada. Los borradores y las correcciones pendientes se conservan por separado.",
  despublicada:
    "El Supervisor retiró la noticia del sitio público. Se conserva internamente y requiere una nueva aprobación para volver a publicarse.",
  expirada:
    "La vigencia terminó. La noticia se conserva internamente y ya no aparece en el sitio público.",
};
export function EstadoPublicacion({ noticia }: { noticia: Noticia }) {
  const vencida =
    noticia.estado_publicacion === "publicada" &&
    !!noticia.retiro_programado_en &&
    new Date(noticia.retiro_programado_en).getTime() <= Date.now();
  return (
    <section className="bloque-editorial" aria-label="Estado de publicación">
      <h2>
        Estado de publicación ·{" "}
        {nombres[noticia.estado_publicacion] ?? noticia.estado_publicacion}
      </h2>
      <p>
        {vencida
          ? "La vigencia autorizada terminó y la API pública ya oculta esta noticia. Actualiza el estado para consultar el registro de caducidad del servidor."
          : explicaciones[noticia.estado_publicacion]}
      </p>
      {noticia.publicada_en && (
        <p>
          Publicación efectiva: {mostrarFechaEditorial(noticia.publicada_en)} ·
          hora de Ecuador.
        </p>
      )}
      {noticia.retiro_programado_en && (
        <p>
          Retiro autorizado:{" "}
          {mostrarFechaEditorial(noticia.retiro_programado_en)} · hora de
          Ecuador.
        </p>
      )}
      {noticia.estado_publicacion === "publicada" &&
        !noticia.retiro_programado_en && <p>Sin retiro automático.</p>}
      {noticia.estado_publicacion === "publicada" &&
        !vencida &&
        noticia.slug && (
          <a
            href={"/#publico/noticia/" + encodeURIComponent(noticia.slug)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Ver noticia pública (otra pestaña)
          </a>
        )}
    </section>
  );
}
