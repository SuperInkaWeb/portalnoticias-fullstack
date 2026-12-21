import { SolicitudesEditoriales } from "../editorial/SolicitudesEditoriales";
import { useEffect, useState } from "react";
import {
  apiEditorial,
  esErrorAcceso,
  mensajeError,
} from "../editorial/api-editorial";
import { ContenidoPrevio } from "../editorial/VistaPrevia";
import { HistorialNoticia } from "../editorial/HistorialNoticia";
import { estadosTrabajo, mostrarFechaEditorial } from "../editorial/propuesta";
import type { ContextoEditorial } from "../editorial/modelos";
import { DecisionEditorial } from "./DecisionEditorial";
import { RetirarNoticia } from "./RetirarNoticia";
import { EstadoPublicacion } from "../editorial/EstadoPublicacion";
import { estadosPublicacion } from "./modelos";
import type { NoticiaSupervision } from "./modelos";
import "./supervision.css";

export function RevisionNoticia({
  id,
  administracion = false,
  actividad,
  accesoRechazado,
  cambios,
}: ContextoEditorial & {
  id: string;
  administracion?: boolean;
  cambios: (v: boolean) => void;
}) {
  const [noticia, setNoticia] = useState<NoticiaSupervision | null>(null),
    [clasificacion, setClasificacion] = useState(""),
    [cargando, setCargando] = useState(true),
    [error, setError] = useState(""),
    [recarga, setRecarga] = useState(0),
    [mensaje, setMensaje] = useState("");
  const [decision, setDecision] = useState<
    "aprobar" | "devolver" | "retirar" | null
  >(null);
  useEffect(() => {
    const c = new AbortController();
    setCargando(true);
    setError("");
    setNoticia(null);
    void Promise.all([
      apiEditorial<NoticiaSupervision>("supervision/noticias/" + id, c.signal),
      apiEditorial<{ id_seccion: string; nombre_seccion: string }[]>(
        "catalogos/secciones",
        c.signal,
      ),
      apiEditorial<{ id_categoria: string; nombre_categoria: string }[]>(
        "catalogos/categorias",
        c.signal,
      ),
    ])
      .then(([n, s, cat]) => {
        if (c.signal.aborted) return;
        if (!n.versiones[0]) throw Error("Sin versión");
        const v = n.versiones[0];
        setNoticia(n);
        setClasificacion(
          [
            s.find((x) => x.id_seccion === v.id_seccion)?.nombre_seccion,
            cat.find((x) => x.id_categoria === v.id_categoria)
              ?.nombre_categoria,
          ]
            .filter(Boolean)
            .join(" / "),
        );
        actividad();
      })
      .catch((e: unknown) => {
        if (!c.signal.aborted) {
          if (esErrorAcceso(e)) accesoRechazado();
          else setError(mensajeError(e));
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setCargando(false);
      });
    return () => c.abort();
  }, [id, recarga, actividad, accesoRechazado]);
  function recargar() {
    setDecision(null);
    setRecarga((x) => x + 1);
  }
  return (
    <section
      className="editorial supervision"
      aria-labelledby="titulo-revision"
    >
      <div className="titulo-editorial">
        <div>
          <span className="etiqueta">
            {administracion
              ? "Administración de publicaciones"
              : "Espacio del Supervisor"}
          </span>
          <h1 id="titulo-revision">Revisar noticia</h1>
        </div>
        <div className="acciones-editoriales">
          <button
            className="boton-secundario"
            disabled={cargando || !!decision}
            onClick={recargar}
          >
            Actualizar estado
          </button>
          <a href={administracion ? "#publicaciones" : "#revision"}>
            {administracion ? "Volver a publicaciones" : "Volver a la bandeja"}
          </a>
        </div>
      </div>
      {mensaje && (
        <p role="status" className="aviso-editorial">
          {mensaje}
        </p>
      )}
      {cargando && <p role="status">Consultando contenido para revisión…</p>}
      {error && (
        <div role="alert" className="mensaje mensaje-denegada">
          <p>{error}</p>
          <button className="boton-secundario" onClick={recargar}>
            Volver a intentar
          </button>
        </div>
      )}
      {noticia && !cargando && !error && (
        <>
          <nav className="accesos-revision" aria-label="Recorrido de revisión">
            {[
              ["lectura-revision", "Leer contenido"],
              ["decision-revision", "Ir a decisión editorial"],
            ].map(([destino, texto]) => (
              <button
                type="button"
                className="boton-secundario"
                key={destino}
                onClick={() => {
                  const zona = document.getElementById(destino);
                  zona?.focus({ preventScroll: true });
                  zona?.scrollIntoView?.({ block: "start" });
                }}
              >
                {texto}
              </button>
            ))}
          </nav>
          <div className="bloque-editorial resumen-revision">
            <span className="etiqueta">
              Versión {noticia.versiones[0].numero}
            </span>
            <h2>{noticia.versiones[0].titulo}</h2>
            <p className="estados-de-revision">
              <span><strong>Trabajo: </strong>
                {estadosTrabajo[noticia.versiones[0].estado_trabajo] ?? noticia.versiones[0].estado_trabajo}
              </span>
              <span><strong>Publicación: </strong>
                {estadosPublicacion[noticia.estado_publicacion] ?? noticia.estado_publicacion}
              </span>
            </p>
            <p>
              Enviada: {mostrarFechaEditorial(noticia.versiones[0].enviada_en)}{" "}
              · hora de Perú
            </p>
            <p>
              El Supervisor revisa y decide; el contenido solo lo modifica el
              Editor.
            </p>
          </div>
          <EstadoPublicacion noticia={noticia} />
          <SolicitudesEditoriales
            id={id}
            supervision
            actividad={actividad}
            accesoRechazado={accesoRechazado}
            resuelta={recargar}
          />
          <section
            className="bloque-editorial"
            aria-label="Horarios autorizados"
          >
            <h2>Publicación y retiro</h2>
            <p>
              El servidor revisa los horarios al arrancar y cada 30 segundos.
              Usa Actualizar estado para consultar el resultado; esta pantalla
              no se actualiza automáticamente.
            </p>
            <p>
              Si el servidor se interrumpe, recupera lo pendiente al volver. Si
              toda la vigencia terminó durante la interrupción, no publica la
              noticia caducada.
            </p>
            <p>
              Si una publicación programada tiene destacado, su posición debe
              estar libre al ejecutarse. Si está ocupada, la noticia se publica
              sin destacado y se registra el conflicto.
            </p>
            {noticia.programaciones?.map((p) => (
              <article key={p.id_programacion_publicacion}>
                <h3>
                  Programación ·{" "}
                  {(
                    {
                      pendiente: "Pendiente de ejecución",
                      ejecutada: "Ejecutada",
                      cancelada: "Cancelada",
                      suspendida: "Suspendida",
                      expirada: "Vigencia finalizada sin publicar",
                    } as Record<string, string>
                  )[p.estado] ?? p.estado}
                </h3>
                <p>
                  Publicación autorizada:{" "}
                  {mostrarFechaEditorial(p.publicacion_autorizada_en)} · hora de
                  Perú.
                </p>
                <p>
                  {p.retiro_autorizado_en
                    ? "Retiro autorizado: " +
                      mostrarFechaEditorial(p.retiro_autorizado_en)
                    : "Sin retiro automático"}
                </p>
                {p.ejecutada_en && (
                  <p>
                    Ejecución efectiva: {mostrarFechaEditorial(p.ejecutada_en)}
                  </p>
                )}
              </article>
            ))}
            {noticia.estado_publicacion === "publicada" &&
              noticia.id_version_publica &&
              (!noticia.retiro_programado_en ||
                new Date(noticia.retiro_programado_en).getTime() >
                  Date.now()) && (
                <button
                  className="boton-secundario"
                  onClick={() => setDecision("retirar")}
                >
                  Retirar del sitio público
                </button>
              )}
          </section>
          <div className="mesa-revision">
          <div id="lectura-revision" tabIndex={-1}>
            <ContenidoPrevio noticia={noticia} clasificacion={clasificacion} />
          </div>
          <section
            id="decision-revision"
            tabIndex={-1}
            className="bloque-editorial"
            aria-label="Decisión editorial"
          >
            <h2>Decisión editorial</h2>
            <dl className="resumen-propuesta">
              <dt>Propuesta del Editor</dt>
              <dd>
                {noticia.versiones[0].modalidad_propuesta === "programada"
                  ? "Programar · " +
                    mostrarFechaEditorial(
                      noticia.versiones[0].publicacion_propuesta_en,
                    )
                  : "Publicar al aprobar"}
              </dd>
              <dt>Retiro propuesto</dt>
              <dd>
                {noticia.versiones[0].retiro_propuesto_en
                  ? mostrarFechaEditorial(
                      noticia.versiones[0].retiro_propuesto_en,
                    )
                  : "Sin retiro automático"}
              </dd>
              <dt>Destacado</dt>
              <dd>
                {noticia.versiones[0].destacado_propuesto
                  ? "El Editor propone destacarla"
                  : "El Editor no propone destacado"}
              </dd>
            </dl>
            {noticia.versiones[0].estado_trabajo === "pendiente_aprobacion" ? (
              <>
                <p>
                  Comprueba el contenido, sus recursos y la propuesta antes de
                  registrar tu decisión.
                </p>
                <div className="acciones-editoriales">
                  <button
                    className="boton-secundario"
                    onClick={() => setDecision("devolver")}
                  >
                    Devolver con observaciones
                  </button>
                  <button
                    className="boton-principal boton-editorial"
                    onClick={() => setDecision("aprobar")}
                  >
                    {noticia.versiones[0].modalidad_propuesta === "programada"
                      ? "Confirmar programación"
                      : "Aprobar y publicar"}
                  </button>
                </div>
              </>
            ) : (
              <p className="aviso-editorial">
                {noticia.versiones[0].estado_trabajo === "devuelta"
                  ? "Devuelta al Editor. Espera su corrección y reenvío para volver a decidir."
                  : noticia.versiones[0].estado_trabajo === "borrador"
                    ? "Esta versión está en preparación. Espera el envío del Editor antes de registrar una decisión."
                    : "Esta versión ya está resuelta y cerrada para edición. Consulta el historial para conocer la autorización."}
              </p>
            )}
          </section>
          </div>
          {!!noticia.revisiones?.length && (
            <details className="bloque-editorial decisiones-previas">
              <summary>Decisiones registradas</summary>
              {noticia.revisiones.map((r) => (
                <article key={r.id_revision_editorial}>
                  <h3>
                    {r.decision === "devuelta"
                      ? "Devuelta con observaciones"
                      : "Aprobada"}
                  </h3>
                  <p>
                    {r.supervisor?.nombre_usuario ?? "Supervisor"} ·{" "}
                    {mostrarFechaEditorial(r.decidida_en)} · hora de Perú
                  </p>
                  {r.observaciones && (
                    <p className="observacion-texto">{r.observaciones}</p>
                  )}
                  {r.decision === "aprobada" && (
                    <p>
                      {r.modalidad_autorizada === "programada"
                        ? "Publicación autorizada para "
                        : "Publicada al aprobar: "}
                      {mostrarFechaEditorial(r.publicacion_autorizada_en)}
                      {r.retiro_autorizado_en
                        ? " · Retiro autorizado: " +
                          mostrarFechaEditorial(r.retiro_autorizado_en)
                        : " · Sin retiro automático"}
                    </p>
                  )}
                  <p>
                    Contenido evaluado: versión {r.contenido_evaluado.numero} ·{" "}
                    {r.contenido_evaluado.titulo}
                  </p>
                </article>
              ))}
            </details>
          )}
          <HistorialNoticia
            key={recarga}
            id={id}
            supervision
            revision={recarga}
            actividad={actividad}
            accesoRechazado={accesoRechazado}
          />
          {decision === "retirar" && (
            <RetirarNoticia
              noticia={noticia}
              cerrar={() => setDecision(null)}
              recargar={recargar}
              completada={() => {
                setMensaje(
                  "Noticia retirada del sitio público. El motivo quedó en el historial y se cancelaron sus programaciones pendientes.",
                );
                recargar();
              }}
              cambios={cambios}
              actividad={actividad}
              accesoRechazado={accesoRechazado}
            />
          )}
          {decision && decision !== "retirar" && (
            <DecisionEditorial
              noticia={noticia}
              tipo={decision}
              cerrar={() => setDecision(null)}
              recargar={recargar}
              completada={(m) => {
                setMensaje(m);
                recargar();
              }}
              cambios={cambios}
              actividad={actividad}
              accesoRechazado={accesoRechazado}
            />
          )}
        </>
      )}
    </section>
  );
}
