import { AvisoDescartar } from "../editorial/AvisoDescartar";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  apiEditorial,
  ErrorEditorial,
  esErrorAcceso,
  mensajeError,
} from "../editorial/api-editorial";
import {
  fechaLima,
  fechaUTC,
  mostrarFechaEditorial,
} from "../editorial/propuesta";
import { Ayuda } from "../editorial/Ayuda";
import type { ContextoEditorial } from "../editorial/modelos";
import type { NoticiaSupervision } from "./modelos";

export function DecisionEditorial({
  noticia,
  tipo,
  cerrar,
  completada,
  recargar,
  cambios,
  actividad,
  accesoRechazado,
}: ContextoEditorial & {
  noticia: NoticiaSupervision;
  tipo: "aprobar" | "devolver";
  cerrar: () => void;
  completada: (mensaje: string) => void;
  recargar: () => void;
  cambios: (valor: boolean) => void;
}) {
  const v = noticia.versiones[0],
    titulo = useId(),
    dialogo = useRef<HTMLDialogElement>(null),
    control = useRef(new AbortController()),
    enviando = useRef(false);
  const original = useRef({
    modalidad:
      v.modalidad_propuesta === "programada" ? "programada" : "inmediata",
    publicacion: fechaLima(v.publicacion_propuesta_en),
    retiro: fechaLima(v.retiro_propuesto_en),
    destacar: !!v.destacado_propuesto,
    posicion: "",
    observaciones: "",
    republicar: false,
  });
  const [datos, setDatos] = useState(original.current),
    [ocupado, setOcupado] = useState(false),
    [error, setError] = useState(""),
    [errores, setErrores] = useState<string[]>([]),
    [conflicto, setConflicto] = useState(false);
  const pendiente = JSON.stringify(datos) !== JSON.stringify(original.current);
  useEffect(() => {
    cambios(pendiente || ocupado);
    return () => cambios(false);
  }, [pendiente, ocupado, cambios]);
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
    if (pendiente) {
      setConfirmarDescarte(true);
      return;
    }
    cerrar();
  }
  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (enviando.current || conflicto) return;
    setError("");
    setErrores([]);
    let cuerpo: Record<string, unknown> = {
      id_version_noticia: v.id_version_noticia,
    };
    if (tipo === "devolver") {
      if (!datos.observaciones.trim()) {
        setError(
          "Escribe las observaciones para que el Editor sepa qué corregir.",
        );
        return;
      }
      cuerpo.observaciones = datos.observaciones.trim();
    } else {
      try {
        const publicacion =
          datos.modalidad === "programada"
            ? datos.publicacion === original.current.publicacion &&
              v.publicacion_propuesta_en
              ? v.publicacion_propuesta_en
              : fechaUTC(datos.publicacion)
            : null;
        const retiro =
          datos.retiro === original.current.retiro && v.retiro_propuesto_en
            ? v.retiro_propuesto_en
            : fechaUTC(datos.retiro);
        if (
          datos.modalidad === "programada" &&
          (!publicacion || Date.parse(publicacion) <= Date.now())
        ) {
          setError(
            "Indica una fecha y hora de publicación futuras o elige Publicar al aprobar.",
          );
          return;
        }
        if (
          retiro &&
          Date.parse(retiro) <=
            Math.max(Date.now(), publicacion ? Date.parse(publicacion) : 0)
        ) {
          setError("El retiro debe ser futuro y posterior a la publicación.");
          return;
        }
        if (datos.destacar && !datos.posicion) {
          setError("Elige una posición de destacado entre 1 y 5.");
          return;
        }
        cuerpo = {
          ...cuerpo,
          ...(datos.republicar ? { confirmar_republicacion: true } : {}),
          modalidad_autorizada: datos.modalidad,
          publicacion_autorizada_en: publicacion,
          retiro_autorizado_en: retiro,
          destacar: datos.destacar,
          ...(datos.destacar
            ? { posicion_destacado: Number(datos.posicion) }
            : {}),
        };
      } catch {
        setError("Revisa las fechas y horas de la autorización.");
        return;
      }
    }
    enviando.current = true;
    setOcupado(true);
    try {
      await apiEditorial<NoticiaSupervision>(
        "supervision/noticias/" + noticia.id_noticia + "/" + tipo,
        control.current.signal,
        "POST",
        cuerpo,
      );
      if (!control.current.signal.aborted) {
        actividad();
        completada(
          tipo === "devolver"
            ? "Noticia devuelta. El Editor ya puede consultar las observaciones, corregir y reenviar."
            : datos.modalidad === "programada"
              ? "Programación autorizada. El servidor publicará al llegar el horario y mientras la noticia siga vigente. Actualiza el estado para consultar la ejecución."
              : "Noticia aprobada y publicada. La versión quedó cerrada para edición.",
        );
      }
    } catch (fallo) {
      if (control.current.signal.aborted) return;
      if (esErrorAcceso(fallo)) accesoRechazado();
      else {
        setError(mensajeError(fallo));
        if (fallo instanceof ErrorEditorial) {
          setErrores(fallo.errores.map((x) => x.mensaje));
          setConflicto(
            fallo.codigo === 409 &&
              !fallo.message.includes("posición de destacado"),
          );
        }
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
        <h2 id={titulo}>
          {tipo === "devolver"
            ? "Devolver con observaciones"
            : datos.modalidad === "programada"
              ? "Confirmar programación"
              : "Aprobar y publicar"}
        </h2>
        <div className="acciones-dialogo">
          <Ayuda nombre={tipo === "devolver" ? "Cómo devolver una noticia" : "Cómo aprobar y publicar una noticia"}>
            <p>
              {tipo === "devolver"
                ? "Explica qué debe corregirse. El Editor podrá modificar y reenviar; tu devolución y la copia evaluada quedarán en el historial."
                : "Confirma la modalidad y los horarios de publicación y retiro. Son horas de Perú. La publicación inmediata se ejecuta al confirmar; programar registra la autorización para una ejecución posterior."}
            </p>
            <p>
              {tipo === "aprobar"
                ? "Destacar ocupa una de las cinco posiciones; 1 tiene la prioridad más alta. Si ya está ocupada al aprobar, elige otra. Si se ocupa antes de ejecutar una programación, la noticia se publica sin destacar y se registra el conflicto."
                : "Devolver no modifica la versión pública anterior. Las observaciones son obligatorias y admiten hasta 5000 caracteres."}
            </p>
          </Ayuda>
          <button
            type="button"
            className="cerrar-dialogo"
            aria-label="Cerrar decisión"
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
      <p className="nombre-confirmacion">{v.titulo}</p>
      <p>
        Versión {v.numero} · contenido enviado el{" "}
        {mostrarFechaEditorial(v.enviada_en)} (Perú)
      </p>
      <form onSubmit={(e) => void confirmar(e)}>
        {tipo === "aprobar" &&
          noticia.estado_publicacion === "despublicada" && (
            <label>
              <input
                type="checkbox"
                required
                checked={datos.republicar}
                onChange={(e) =>
                  setDatos({ ...datos, republicar: e.target.checked })
                }
              />
              Confirmo la republicación de la noticia retirada con esta versión
              y vigencia.
            </label>
          )}
        <fieldset className="campos-catalogo" disabled={ocupado || conflicto}>
          {tipo === "devolver" ? (
            <label>
              Observaciones para el Editor
              <textarea
                maxLength={5000}
                rows={5}
                value={datos.observaciones}
                onChange={(e) =>
                  setDatos({ ...datos, observaciones: e.target.value })
                }
              />
              <small>
                {datos.observaciones.length}/5000 caracteres. Indica qué debe
                corregir antes de reenviar.
              </small>
            </label>
          ) : (
            <>
              <div className="resumen-propuesta">
                <strong>Propuesta del Editor</strong>
                <p>
                  {v.modalidad_propuesta === "programada"
                    ? "Programar · " +
                      mostrarFechaEditorial(v.publicacion_propuesta_en)
                    : "Publicar al aprobar"}
                </p>
                <p>
                  {v.retiro_propuesto_en
                    ? "Retiro: " + mostrarFechaEditorial(v.retiro_propuesto_en)
                    : "Sin retiro automático"}{" "}
                  ·{" "}
                  {v.destacado_propuesto
                    ? "Propone destacar"
                    : "Sin propuesta de destacado"}
                </p>
              </div>
              <label>
                Modalidad autorizada
                <select
                  value={datos.modalidad}
                  onChange={(e) =>
                    setDatos({ ...datos, modalidad: e.target.value })
                  }
                >
                  <option value="inmediata">Publicar al aprobar</option>
                  <option value="programada">Programar publicación</option>
                </select>
              </label>
              <p className="hora-editorial">
                Fechas y horas de Perú · UTC−05:00.
              </p>
              {datos.modalidad === "programada" && (
                <label>
                  Fecha y hora de publicación autorizada
                  <input
                    type="datetime-local"
                    step="60"
                    value={datos.publicacion}
                    onChange={(e) =>
                      setDatos({ ...datos, publicacion: e.target.value })
                    }
                  />
                  <small>
                    Debe ser futura. Si el horario propuesto venció, confirma
                    uno nuevo o cambia la modalidad.
                  </small>
                </label>
              )}
              <label>
                Retiro automático autorizado (opcional)
                <input
                  type="datetime-local"
                  step="60"
                  value={datos.retiro}
                  onChange={(e) =>
                    setDatos({ ...datos, retiro: e.target.value })
                  }
                />
                <small>
                  Dejar vacío autoriza la publicación sin retiro automático.
                </small>
              </label>
              <label className="opcion-destacado">
                <input
                  type="checkbox"
                  checked={datos.destacar}
                  onChange={(e) =>
                    setDatos({
                      ...datos,
                      destacar: e.target.checked,
                      posicion: "",
                    })
                  }
                />
                Destacar en portada
              </label>
              {datos.destacar && (
                <label>
                  Posición de destacado
                  <select
                    value={datos.posicion}
                    onChange={(e) =>
                      setDatos({ ...datos, posicion: e.target.value })
                    }
                  >
                    <option value="">Elegir posición</option>
                    {[1, 2, 3, 4, 5].map((x) => (
                      <option key={x} value={x}>
                        {x}
                        {x === 1 ? " · Principal" : ""}
                      </option>
                    ))}
                  </select>
                  <small>
                    Solo se muestran cinco destacados. Una posición ocupada no
                    se reemplaza automáticamente.
                  </small>
                </label>
              )}
            </>
          )}
        </fieldset>
        <p className="aviso-editorial">
          {tipo === "devolver"
            ? "La noticia volverá a Devuelta para que el Editor corrija."
            : datos.modalidad === "programada"
              ? "Se autorizará el horario y se cerrará la versión. El servidor comprueba las programaciones cada 30 segundos. Si se interrumpe, ejecutará lo pendiente al volver siempre que siga vigente."
              : "Al confirmar se publicará el contenido guardado y se cerrará la versión para edición."}
          {noticia.id_version_publica && tipo === "devolver"
            ? " La versión pública anterior seguirá visible."
            : ""}
          {noticia.id_version_publica && tipo === "aprobar"
            ? datos.modalidad === "programada"
              ? " La versión pública anterior sigue vigente hasta ejecutar el reemplazo."
              : " La versión pública se reemplazará por esta versión aprobada."
            : ""}
        </p>
        {error && (
          <div role="alert" className="mensaje mensaje-denegada">
            <p>{error}</p>
            {errores.length > 0 && (
              <ul>
                {errores.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {conflicto && (
          <button type="button" className="boton-secundario" onClick={recargar}>
            Volver a consultar la noticia
          </button>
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
          <button
            className="boton-principal boton-editorial"
            disabled={ocupado || conflicto}
          >
            {ocupado
              ? "Registrando decisión…"
              : tipo === "devolver"
                ? "Confirmar devolución"
                : datos.modalidad === "programada"
                  ? "Autorizar programación"
                  : "Publicar ahora"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
