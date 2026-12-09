import { useEffect, useId, useRef, useState } from "react";
import {
  apiEditorial,
  ErrorEditorial,
  esErrorAcceso,
  mensajeError,
} from "./api-editorial";
import type { ErrorCampoEditorial } from "./api-editorial";
import type { ContextoEditorial, Noticia } from "./modelos";
import { mostrarFechaEditorial } from "./propuesta";
export function ConfirmarEnvio({
  noticia,
  cerrar,
  enviado,
  recargar,
  procesando,
  actividad,
  accesoRechazado,
}: ContextoEditorial & {
  noticia: Noticia;
  cerrar: () => void;
  enviado: (n: Noticia) => void;
  recargar: () => void;
  procesando: (valor: boolean) => void;
}) {
  const ventana = useRef<HTMLDialogElement>(null);
  const control = useRef(new AbortController());
  const titulo = useId();
  const v = noticia.versiones[0];
  const reenvio = v.estado_trabajo === "devuelta";
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [faltantes, setFaltantes] = useState<ErrorCampoEditorial[]>([]);
  const [conflicto, setConflicto] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    control.current = c;
    const d = ventana.current;
    const origen = document.activeElement;
    d?.showModal();
    return () => {
      c.abort();
      procesando(false);
      d?.close();
      if (origen instanceof HTMLElement && origen.isConnected) origen.focus();
    };
  }, [procesando]);

  async function enviar() {
    if (ocupado) return;
    setOcupado(true);
    procesando(true);
    setError("");
    setFaltantes([]);
    setConflicto(false);
    try {
      const n = await apiEditorial<Noticia>(
        "noticias/" + noticia.id_noticia + "/enviar-revision",
        control.current.signal,
        "POST",
        { id_version_noticia: v.id_version_noticia },
      );
      if (!control.current.signal.aborted) {
        actividad();
        enviado(n);
      }
    } catch (fallo) {
      if (control.current.signal.aborted) return;
      if (esErrorAcceso(fallo)) accesoRechazado();
      else {
        setError(mensajeError(fallo));
        if (fallo instanceof ErrorEditorial) {
          setFaltantes(fallo.errores);
          setConflicto(fallo.codigo === 409);
        }
      }
    } finally {
      procesando(false);
      if (!control.current.signal.aborted) setOcupado(false);
    }
  }
  return (
    <dialog
      ref={ventana}
      className="dialogo-catalogo confirmar-envio"
      aria-labelledby={titulo}
      onCancel={(e) => {
        e.preventDefault();
        if (!ocupado) cerrar();
      }}
    >
      <div className="encabezado-dialogo">
        <h2 id={titulo}>
          {reenvio ? "Reenviar a revisión" : "Enviar a revisión"}
        </h2>
        <button
          className="cerrar-dialogo"
          aria-label="Cerrar confirmación"
          disabled={ocupado}
          onClick={cerrar}
        >
          ×
        </button>
      </div>
      <p className="nombre-confirmacion">{v.titulo}</p>
      <dl className="resumen-propuesta">
        <dt>Propuesta guardada</dt>
        <dd>
          {v.modalidad_propuesta === "programada"
            ? "Programar publicación"
            : v.modalidad_propuesta === "inmediata"
              ? "Publicar al aprobar"
              : "Por definir"}
        </dd>
        {v.modalidad_propuesta === "programada" && (
          <>
            <dt>Publicación · hora de Ecuador</dt>
            <dd>{mostrarFechaEditorial(v.publicacion_propuesta_en)}</dd>
          </>
        )}
        <dt>Retiro automático · hora de Ecuador</dt>
        <dd>
          {v.retiro_propuesto_en
            ? mostrarFechaEditorial(v.retiro_propuesto_en)
            : "Sin retiro automático"}
        </dd>
        <dt>Destacado</dt>
        <dd>
          {v.destacado_propuesto
            ? "Propuesto, sujeto a confirmación"
            : "Sin propuesta de destacado"}
        </dd>
      </dl>
      <p>
        Se enviará el contenido guardado. Quedará{" "}
        <strong>Pendiente de aprobación</strong> y ya no podrás modificar sus
        datos ni imágenes mientras esté en revisión. Enviar no publica la
        noticia.
      </p>
      {error && (
        <div role="alert" className="mensaje mensaje-denegada">
          <strong>{error}</strong>
          {!!faltantes.length && (
            <ul>
              {faltantes.map((f, i) => (
                <li key={f.codigo + i}>{f.mensaje}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {conflicto && (
        <button
          className="boton-secundario"
          disabled={ocupado}
          onClick={recargar}
        >
          Volver a consultar la noticia
        </button>
      )}
      <div className="pie-dialogo">
        <button
          className="boton-secundario"
          disabled={ocupado}
          onClick={cerrar}
        >
          {faltantes.length ? "Volver a corregir" : "Cancelar"}
        </button>
        <button
          className="boton-principal boton-editorial"
          disabled={ocupado || conflicto}
          onClick={() => void enviar()}
        >
          {ocupado
            ? "Enviando…"
            : reenvio
              ? "Confirmar reenvío"
              : "Confirmar envío"}
        </button>
      </div>
    </dialog>
  );
}
