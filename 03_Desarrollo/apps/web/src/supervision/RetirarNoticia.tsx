import { AvisoDescartar } from "../editorial/AvisoDescartar";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Ayuda } from "../editorial/Ayuda";
import {
  apiEditorial,
  ErrorEditorial,
  esErrorAcceso,
  mensajeError,
} from "../editorial/api-editorial";
import type { ContextoEditorial } from "../editorial/modelos";
import type { NoticiaSupervision } from "./modelos";

export function RetirarNoticia({
  noticia,
  cerrar,
  completada,
  recargar,
  cambios,
  actividad,
  accesoRechazado,
}: ContextoEditorial & {
  noticia: NoticiaSupervision;
  cerrar: () => void;
  completada: () => void;
  recargar: () => void;
  cambios: (v: boolean) => void;
}) {
  const titulo = useId(),
    dialogo = useRef<HTMLDialogElement>(null);
  const control = useRef(new AbortController()),
    enviando = useRef(false);
  const [motivo, setMotivo] = useState(""),
    [ocupado, setOcupado] = useState(false),
    [error, setError] = useState(""),
    [conflicto, setConflicto] = useState(false);
  useEffect(() => {
    cambios(!!motivo || ocupado);
    return () => cambios(false);
  }, [motivo, ocupado, cambios]);
  useEffect(() => {
    const c = new AbortController();
    control.current = c;
    const d = dialogo.current,
      origen = document.activeElement;
    d?.showModal();
    return () => {
      c.abort();
      d?.close();
      if (origen instanceof HTMLElement && origen.isConnected) origen.focus();
    };
  }, []);
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);
  function cancelar() {
    if (enviando.current) return;
    if (motivo) {
      setConfirmarDescarte(true);
      return;
    }
    cerrar();
  }
  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (enviando.current || conflicto) return;
    if (!motivo.trim()) {
      setError("Indica el motivo del retiro.");
      return;
    }
    enviando.current = true;
    setOcupado(true);
    setError("");
    try {
      await apiEditorial(
        "supervision/noticias/" + noticia.id_noticia + "/despublicar",
        control.current.signal,
        "POST",
        {
          id_version_publica: noticia.id_version_publica,
          motivo: motivo.trim(),
        },
      );
      if (!control.current.signal.aborted) {
        actividad();
        completada();
      }
    } catch (fallo) {
      if (control.current.signal.aborted) return;
      if (esErrorAcceso(fallo)) accesoRechazado();
      else {
        setError(mensajeError(fallo));
        setConflicto(fallo instanceof ErrorEditorial && fallo.codigo === 409);
      }
    } finally {
      enviando.current = false;
      if (!control.current.signal.aborted) setOcupado(false);
    }
  }
  return (
    <dialog
      ref={dialogo}
      className="dialogo-catalogo decision-editorial"
      aria-labelledby={titulo}
      onCancel={(e) => {
        e.preventDefault();
        cancelar();
      }}
    >
      <div className="encabezado-dialogo">
        <h2 id={titulo}>Retirar del sitio público</h2>
        <div className="acciones-dialogo">
          <Ayuda nombre="Cómo retirar una publicación">
            <p>
              Indica por qué se retira la noticia. El motivo, tu nombre y la
              fecha quedarán en el historial.
            </p>
            <p>
              Se conserva el contenido interno. Se desactiva el destacado y se
              cancelan las programaciones pendientes, incluidas las
              correcciones. Volver a publicarla requiere una nueva aprobación.
            </p>
          </Ayuda>
          <button
            type="button"
            className="cerrar-dialogo"
            aria-label="Cerrar retiro"
            disabled={ocupado}
            onClick={cancelar}
          >
            ×
          </button>
        </div>
      </div>
      {confirmarDescarte && (
        <AvisoDescartar
          continuar={() => setConfirmarDescarte(false)}
          descartar={cerrar}
        />
      )}
      <p className="aviso-editorial">
        Retirarás la versión pública actual. Las versiones de trabajo se
        conservarán. La noticia dejará de aparecer en el sitio público.
      </p>
      <form onSubmit={(e) => void confirmar(e)}>
        <fieldset className="campos-catalogo" disabled={ocupado || conflicto}>
          <label>
            Motivo del retiro
            <textarea
              rows={5}
              maxLength={5000}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
            <small>
              {motivo.length}/5000 caracteres. El motivo es obligatorio.
            </small>
          </label>
        </fieldset>
        {error && (
          <p role="alert" className="mensaje mensaje-denegada">
            {error}
          </p>
        )}
        {conflicto && (
          <p>
            El estado o la versión pública cambió. Actualiza la noticia antes de
            decidir otro retiro.
          </p>
        )}
        <div className="pie-dialogo">
          <button
            type="button"
            className="boton-secundario"
            disabled={ocupado}
            onClick={cancelar}
          >
            Cancelar
          </button>
          {conflicto ? (
            <button
              type="button"
              className="boton-principal"
              onClick={() => {
                if (
                  !motivo ||
                  window.confirm(
                    "Se descartará el motivo para consultar el estado actual. ¿Continuar?",
                  )
                )
                  recargar();
              }}
            >
              Actualizar noticia
            </button>
          ) : (
            <button
              type="submit"
              className="boton-principal"
              disabled={ocupado}
            >
              {ocupado ? "Retirando…" : "Confirmar retiro"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
