import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  configuracionCatalogo,
  ErrorCatalogo,
  solicitarCatalogo,
} from "./api-catalogos";
import type { RegistroCatalogo, Seccion, TipoCatalogo } from "./api-catalogos";

export type EdicionCatalogo = {
  modo: "crear" | "editar" | "estado" | "eliminar";
  tipo: TipoCatalogo;
  id?: string;
  nombre: string;
  orden?: number;
  activo?: boolean;
  seccion?: Seccion;
};

function AyudaFormulario({ tipo }: { tipo: TipoCatalogo }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  const nombre = `Cómo configurar la ${configuracionCatalogo[tipo].singular}`;
  return (
    <>
      <button
        type="button"
        className="icono-ayuda"
        aria-label={nombre}
        onClick={() => dialogo.current?.showModal()}
      >
        ?
      </button>
      <dialog
        ref={dialogo}
        className="dialogo-catalogo dialogo-ayuda"
        aria-labelledby={titulo}
        onCancel={(evento) => evento.stopPropagation()}
      >
        <div className="encabezado-dialogo">
          <h2 id={titulo}>{nombre}</h2>
          <button
            type="button"
            className="cerrar-dialogo"
            aria-label="Cerrar ayuda"
            onClick={() => dialogo.current?.close()}
          >
            ×
          </button>
        </div>
        <dl className="contenido-ayuda">
          <dt>Nombre</dt>
          <dd>
            Utiliza un nombre claro para identificar la{" "}
            {configuracionCatalogo[tipo].singular} en el portal.
          </dd>
          {tipo !== "etiqueta" && (
            <>
              <dt>Orden</dt>
              <dd>
                Determina su posición. Los números menores aparecen primero. Se
                permiten enteros desde cero.
              </dd>
            </>
          )}
          {tipo === "categoria" && (
            <>
              <dt>Sección</dt>
              <dd>
                La categoría pertenece a la sección desde la que abriste este
                formulario. Esa relación se conserva al editar.
              </dd>
            </>
          )}
          {tipo === "etiqueta" && (
            <>
              <dt>Nombres equivalentes</dt>
              <dd>
                Las mayúsculas y los espacios repetidos representan la misma
                etiqueta. Si el nombre ya existe como inactivo, puedes reactivar
                ese registro.
              </dd>
            </>
          )}
        </dl>
        <button
          type="button"
          className="boton-secundario"
          onClick={() => dialogo.current?.close()}
        >
          Entendido
        </button>
      </dialog>
    </>
  );
}

export function DialogoCatalogo({
  edicion,
  cerrar,
  guardado,
  eliminado,
  accesoRechazado,
  cambios,
}: {
  edicion: EdicionCatalogo;
  cerrar: () => void;
  guardado: (
    tipo: TipoCatalogo,
    registro: RegistroCatalogo,
    mensaje: string,
  ) => void;
  eliminado: (tipo: TipoCatalogo, id: string) => void;
  accesoRechazado: () => void;
  cambios?: (valor: boolean) => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const peticion = useRef<AbortController | null>(null);
  const titulo = useId();
  const nombreId = useId();
  const ordenId = useId();
  const [confirmacion, setConfirmacion] = useState("");
  const [nombre, setNombre] = useState(edicion.nombre);
  const [orden, setOrden] = useState(String(edicion.orden ?? 0));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const configuracion = configuracionCatalogo[edicion.tipo];
  const modificado =
    edicion.modo === "eliminar"
      ? confirmacion.length > 0
      : edicion.modo !== "estado" &&
        (nombre !== edicion.nombre ||
          (edicion.tipo !== "etiqueta" &&
            orden !== String(edicion.orden ?? 0)));
  useEffect(() => {
    cambios?.(modificado || guardando);
    return () => cambios?.(false);
  }, [modificado, guardando, cambios]);
  function solicitarCierre() {
    if (guardando) return;
    if (edicion.modo === "eliminar") {
      cerrar();
      return;
    }
    if (
      modificado &&
      !window.confirm(
        "Hay cambios sin guardar en este formulario. ¿Deseas descartarlos?",
      )
    )
      return;
    cerrar();
  }
  const verbo =
    edicion.modo === "eliminar"
      ? "Eliminar"
      : edicion.modo === "estado"
        ? edicion.activo
          ? "Desactivar"
          : "Reactivar"
        : edicion.modo === "crear"
          ? "Crear"
          : "Editar";

  useEffect(() => {
    const ventana = dialogo.current;
    const origen = document.activeElement;
    if (!ventana?.open) ventana?.showModal();
    ventana?.querySelector<HTMLInputElement>("input")?.focus();
    return () => {
      peticion.current?.abort();
      ventana?.close();
      if (origen instanceof HTMLElement && origen.isConnected) origen.focus();
    };
  }, []);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (guardando) return;
    if (
      edicion.modo !== "eliminar" &&
      edicion.modo !== "estado" &&
      (!nombre.trim() ||
        (edicion.tipo !== "etiqueta" &&
          (orden.trim() === "" ||
            !Number.isSafeInteger(Number(orden)) ||
            Number(orden) < 0)))
    ) {
      setError("Completa el nombre y utiliza un orden entero desde cero.");
      return;
    }
    const controlador = new AbortController();
    peticion.current = controlador;
    setGuardando(true);
    setError("");
    const datos: Record<string, string | number | boolean> =
      edicion.modo === "estado"
        ? { activo: !edicion.activo }
        : { [configuracion.nombre]: nombre.trim() };
    if (edicion.modo !== "estado" && edicion.tipo !== "etiqueta")
      datos.orden = Number(orden);
    if (
      edicion.modo === "crear" &&
      edicion.tipo === "categoria" &&
      edicion.seccion
    )
      datos.id_seccion = edicion.seccion.id_seccion;
    try {
      if (edicion.modo === "eliminar" && edicion.id) {
        await solicitarCatalogo(
          configuracion.ruta + "/" + edicion.id,
          controlador.signal,
          "DELETE",
          { nombre_confirmacion: confirmacion },
        );
        if (!controlador.signal.aborted) eliminado(edicion.tipo, edicion.id);
        return;
      }
      const registro = await solicitarCatalogo<RegistroCatalogo>(
        configuracion.ruta + (edicion.id ? "/" + edicion.id : ""),
        controlador.signal,
        edicion.modo === "crear" ? "POST" : "PATCH",
        datos,
      );
      const accion =
        edicion.modo === "estado"
          ? edicion.activo
            ? "desactivada"
            : "reactivada"
          : edicion.modo === "crear"
            ? "creada"
            : "actualizada";
      guardado(
        edicion.tipo,
        registro,
        "La " + configuracion.singular + " ha sido " + accion + ".",
      );
    } catch (fallo) {
      if (controlador.signal.aborted) return;
      if (fallo instanceof ErrorCatalogo && [401, 403].includes(fallo.codigo))
        accesoRechazado();
      else
        setError(
          fallo instanceof ErrorCatalogo
            ? fallo.message
            : "No se pudo conectar con el portal. Revisa tu conexión y vuelve a intentarlo.",
        );
    } finally {
      if (!controlador.signal.aborted) setGuardando(false);
    }
  }

  return (
    <dialog
      ref={dialogo}
      className="dialogo-catalogo"
      aria-labelledby={titulo}
      onCancel={(evento) => {
        evento.preventDefault();
        solicitarCierre();
      }}
    >
      <form onSubmit={(evento) => void enviar(evento)}>
        <div className="encabezado-dialogo">
          <h2 id={titulo}>
            {verbo} {configuracion.singular}
          </h2>
          <div className="acciones-dialogo">
            {edicion.modo !== "estado" && edicion.modo !== "eliminar" && (
              <AyudaFormulario tipo={edicion.tipo} />
            )}
            <button
              type="button"
              className="cerrar-dialogo"
              aria-label="Cerrar formulario"
              disabled={guardando}
              onClick={solicitarCierre}
            >
              ×
            </button>
          </div>
        </div>
        {edicion.modo === "eliminar" ? (
          <div className="confirmacion-estado">
            <p>
              Eliminar permanentemente <strong>{edicion.nombre}</strong>.
            </p>
            <p>
              Solo se permite si está desactivada y no está asociada a noticias.
              Para eliminar una sección, primero elimina sus categorías. Esta
              acción no se puede deshacer.
            </p>
            <label className="confirmacion-papelera">
              Escribe el nombre exacto para confirmar
              <input
                value={confirmacion}
                onChange={(e) => setConfirmacion(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                disabled={guardando}
              />
            </label>
          </div>
        ) : edicion.modo === "estado" ? (
          <div className="confirmacion-estado">
            <p className="nombre-confirmacion">{edicion.nombre}</p>
            <p>
              {edicion.activo
                ? "Dejará de estar disponible para nuevas selecciones. Las noticias existentes conservarán sus referencias."
                : "Volverá a estar disponible para nuevas selecciones."}
            </p>
            {edicion.tipo === "seccion" && (
              <p>
                {edicion.activo
                  ? "Las categorías de esta sección también dejarán de estar disponibles para nuevas noticias."
                  : "Sus categorías activas volverán a estar disponibles."}
              </p>
            )}
          </div>
        ) : (
          <fieldset disabled={guardando} className="campos-catalogo">
            {edicion.seccion && (
              <div className="seccion-del-formulario">
                <span>Sección</span>
                <strong>{edicion.seccion.nombre_seccion}</strong>
              </div>
            )}
            <div className="campo-catalogo">
              <label htmlFor={nombreId}>
                Nombre de la {configuracion.singular}
              </label>
              <input
                id={nombreId}
                value={nombre}
                onChange={(evento) => setNombre(evento.target.value)}
                required
                autoComplete="off"
              />
            </div>
            {edicion.tipo !== "etiqueta" && (
              <div className="campo-catalogo campo-orden">
                <label htmlFor={ordenId}>Orden</label>
                <input
                  id={ordenId}
                  type="number"
                  min="0"
                  step="1"
                  value={orden}
                  onChange={(evento) => setOrden(evento.target.value)}
                  required
                />
                <p>Los números menores aparecen primero.</p>
              </div>
            )}
          </fieldset>
        )}
        {error && (
          <div className="mensaje mensaje-denegada" role="alert">
            {error}
          </div>
        )}
        <div className="pie-dialogo">
          <button
            type="button"
            className="boton-secundario"
            disabled={guardando}
            onClick={solicitarCierre}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className={
              "boton-principal boton-guardar" +
              ((edicion.modo === "estado" && edicion.activo) ||
              edicion.modo === "eliminar"
                ? " boton-desactivar"
                : "")
            }
            disabled={
              guardando ||
              (edicion.modo === "eliminar" && confirmacion !== edicion.nombre)
            }
          >
            {guardando
              ? "Guardando…"
              : edicion.modo === "estado" || edicion.modo === "eliminar"
                ? verbo
                : "Guardar"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
