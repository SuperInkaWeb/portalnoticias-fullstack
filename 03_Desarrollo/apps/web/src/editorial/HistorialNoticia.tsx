import { useEffect, useState } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import type { ContextoEditorial, Version } from "./modelos";
import { estadosTrabajo, mostrarFechaEditorial } from "./propuesta";
type Evento = {
  id_evento_historial: string;
  accion: string;
  ocurrido_en: string;
  origen: string;
  motivo: string | null;
  actor: { nombre_usuario: string } | null;
  detalle: {
    estado_anterior?: string;
    estado_nuevo?: string;
    estado_publicacion_anterior?: string;
    estado_publicacion_nuevo?: string;
    publicacion_autorizada_en?: string;
    retiro_autorizado_en?: string | null;
    ejecutada_en?: string | null;
    version_enviada?: Version;
  } | null;
};
type PaginaHistorial = {
  pagina: number;
  total: number;
  total_paginas: number;
  elementos: Evento[];
};
const acciones: Record<string, string> = {
  noticia_restaurada: "Tema restaurado desde Papelera",
  noticia_enviada_papelera: "Tema enviado a Papelera",
  borrador_creado: "Borrador creado",
  borrador_guardado: "Borrador guardado",
  borrador_enviado: "Enviado a revisión",
  borrador_reenviado: "Reenviado a revisión",
  imagenes_version_guardadas: "Imágenes de la versión guardadas",
  noticia_devuelta: "Devuelta con observaciones",
  noticia_aprobada: "Noticia aprobada",
  noticia_publicada: "Noticia publicada",
  publicacion_institucional_inicial: "Publicación institucional inicial autorizada",
  noticia_republicada: "Noticia republicada",
  solicitud_editorial_creada: "Solicitud editorial enviada",
  solicitud_editorial_resuelta: "Solicitud editorial resuelta",
  destacado_programado_omitido: "Publicada sin destacar por posición ocupada",
  publicacion_programada: "Programación autorizada",
  noticia_expirada: "Noticia retirada por fin de vigencia",
  noticia_despublicada: "Noticia retirada por el Supervisor",
  programacion_expirada: "Programación vencida sin publicar",
  programacion_cancelada: "Programación cancelada",
};
export function HistorialNoticia({
  id,
  actividad,
  accesoRechazado,
  revision,
  supervision = false,
  papelera = false,
}: ContextoEditorial & {
  id: string;
  revision: number;
  supervision?: boolean;
  papelera?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<PaginaHistorial | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const [recarga, setRecarga] = useState(0);
  useEffect(() => {
    if (!abierto) return;
    const c = new AbortController();
    setCargando(true);
    setError("");
    void apiEditorial<PaginaHistorial>(
      (supervision ? "supervision/" : "") +
        (papelera ? "noticias/papelera/" : "noticias/") +
        id +
        "/historial?pagina=" +
        pagina +
        "&limite=10",
      c.signal,
    )
      .then((r) => {
        if (c.signal.aborted) return;
        if (pagina > Math.max(1, r.total_paginas)) {
          setPagina(Math.max(1, r.total_paginas));
          return;
        }
        setDatos(r);
        actividad();
      })
      .catch((fallo: unknown) => {
        if (!c.signal.aborted) {
          if (esErrorAcceso(fallo)) accesoRechazado();
          else setError(mensajeError(fallo));
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setCargando(false);
      });
    return () => c.abort();
  }, [
    id,
    abierto,
    pagina,
    recarga,
    revision,
    actividad,
    accesoRechazado,
    supervision,
    papelera,
  ]);
  return (
    <details
      className="bloque-editorial historial-noticia"
      onToggle={(e) => setAbierto(e.currentTarget.open)}
    >
      <summary>Historial de la noticia</summary>
      {abierto && (
        <>
          <p>
            Acciones registradas, de la más antigua a la más reciente. Horas de
            Perú.
          </p>
          <button
            className="boton-secundario"
            disabled={cargando}
            onClick={() => setRecarga((r) => r + 1)}
          >
            Actualizar historial
          </button>
          {cargando && <p role="status">Cargando historial…</p>}
          {error && (
            <p className="mensaje mensaje-denegada" role="alert">
              {error}
            </p>
          )}
          {!cargando && !error && datos && (
            <>
              <p role="status">
                {datos.total}{" "}
                {datos.total === 1
                  ? "evento registrado"
                  : "eventos registrados"}
              </p>
              <ol className="lista-historial">
                {datos.elementos.map((e) => (
                  <li key={e.id_evento_historial}>
                    <h3>{acciones[e.accion] ?? "Acción registrada"}</h3>
                    <p>
                      <time dateTime={e.ocurrido_en}>
                        {mostrarFechaEditorial(e.ocurrido_en)}
                      </time>{" "}
                      ·{" "}
                      {e.actor?.nombre_usuario ??
                        (e.origen === "sistema"
                          ? "Sistema"
                          : "Actor registrado")}
                    </p>
                    {e.detalle?.estado_nuevo && (
                      <p className="transicion-historial">
                        {e.detalle.estado_anterior
                          ? (estadosTrabajo[e.detalle.estado_anterior] ??
                              e.detalle.estado_anterior) + " → "
                          : ""}
                        {estadosTrabajo[e.detalle.estado_nuevo] ??
                          e.detalle.estado_nuevo}
                      </p>
                    )}
                    {e.motivo && <p>Motivo: {e.motivo}</p>}
                    {e.detalle?.estado_publicacion_nuevo && (
                      <p className="transicion-historial">
                        {e.detalle.estado_publicacion_anterior
                          ? etiquetaPublicacion(
                              e.detalle.estado_publicacion_anterior,
                            ) + " → "
                          : ""}
                        {etiquetaPublicacion(
                          e.detalle.estado_publicacion_nuevo,
                        )}
                      </p>
                    )}
                    {e.detalle?.publicacion_autorizada_en && (
                      <p>
                        Publicación autorizada:{" "}
                        {mostrarFechaEditorial(
                          e.detalle.publicacion_autorizada_en,
                        )}
                      </p>
                    )}
                    {e.detalle?.retiro_autorizado_en && (
                      <p>
                        Retiro autorizado:{" "}
                        {mostrarFechaEditorial(e.detalle.retiro_autorizado_en)}
                      </p>
                    )}
                    {e.detalle?.ejecutada_en && (
                      <p>
                        Ejecución efectiva:{" "}
                        {mostrarFechaEditorial(e.detalle.ejecutada_en)}
                      </p>
                    )}
                    {e.detalle?.version_enviada && (
                      <details className="copia-envio">
                        <summary>Datos del envío conservado</summary>
                        <p>
                          <strong>{e.detalle.version_enviada.titulo}</strong>
                        </p>
                        <p>
                          Versión {e.detalle.version_enviada.numero} ·{" "}
                          {e.detalle.version_enviada.modalidad_propuesta ===
                          "programada"
                            ? "Programar publicación"
                            : "Publicar al aprobar"}
                        </p>
                        {e.detalle.version_enviada.publicacion_propuesta_en && (
                          <p>
                            Publicación propuesta:{" "}
                            {mostrarFechaEditorial(
                              e.detalle.version_enviada
                                .publicacion_propuesta_en,
                            )}
                          </p>
                        )}
                        <p>
                          Se conserva la copia del contenido y sus asociaciones
                          de este envío.
                        </p>
                      </details>
                    )}
                  </li>
                ))}
              </ol>
              {!datos.total && <p>Todavía no hay eventos registrados.</p>}
              {datos.total_paginas > 1 && (
                <nav
                  className="paginacion-temas"
                  aria-label="Paginación del historial"
                >
                  <button
                    className="boton-secundario"
                    disabled={pagina <= 1}
                    onClick={() => setPagina((p) => p - 1)}
                  >
                    Anterior
                  </button>
                  <span>
                    Página {datos.pagina} de {datos.total_paginas}
                  </span>
                  <button
                    className="boton-secundario"
                    disabled={pagina >= datos.total_paginas}
                    onClick={() => setPagina((p) => p + 1)}
                  >
                    Siguiente
                  </button>
                </nav>
              )}
            </>
          )}
        </>
      )}
    </details>
  );
}

function etiquetaPublicacion(estado: string) {
  return (
    (
      {
        publicada: "Publicada",
        despublicada: "Despublicada",
        expirada: "Expirada",
        programada: "Programada",
        sin_publicar: "Sin publicar",
      } as Record<string, string>
    )[estado] ?? estado
  );
}
