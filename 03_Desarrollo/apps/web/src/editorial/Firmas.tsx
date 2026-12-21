import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import type { Firma, ContextoEditorial } from "./modelos";
import { Ayuda } from "./Ayuda";
export function CrearFirma({
  cerrar,
  creada,
  accesoRechazado,
  actividad,
  cambios,
}: ContextoEditorial & { cerrar: () => void; creada: (firma: Firma) => void; cambios?: (valor: boolean) => void }) {
  const ventana = useRef<HTMLDialogElement>(null);
  const control = useRef(new AbortController());
  const titulo = useId();
  const [nombre, setNombre] = useState("");
  const [bio, setBio] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    cambios?.(!!nombre || !!bio || ocupado);
    return () => cambios?.(false);
  }, [nombre, bio, ocupado, cambios]);
  function solicitarCierre() {
    if (ocupado) return;
    if (
      (nombre || bio) &&
      !window.confirm(
        "Hay datos de la firma sin guardar. ¿Deseas descartarlos?",
      )
    )
      return;
    cerrar();
  }
  useEffect(() => {
    const c = new AbortController();
    control.current = c;
    const d = ventana.current;
    const origen = document.activeElement;
    d?.showModal();
    return () => {
      c.abort();
      d?.close();
      if (origen instanceof HTMLElement && origen.isConnected) origen.focus();
    };
  }, []);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado || !nombre.trim()) return;
    setOcupado(true);
    setError("");
    try {
      const firma = await apiEditorial<Firma>(
        "noticias/firmas",
        control.current.signal,
        "POST",
        { nombre_publico_firma: nombre.trim(), biografia: bio.trim() || null },
      );
      actividad();
      creada(firma);
    } catch (fallo) {
      if (!control.current.signal.aborted) {
        if (esErrorAcceso(fallo)) accesoRechazado();
        else setError(mensajeError(fallo));
      }
    } finally {
      if (!control.current.signal.aborted) setOcupado(false);
    }
  }
  return (
    <dialog
      ref={ventana}
      className="dialogo-catalogo"
      aria-labelledby={titulo}
      onCancel={(e) => {
        e.preventDefault();
        solicitarCierre();
      }}
    >
      <form onSubmit={(e) => void enviar(e)}>
        <header className="cabecera-bloque">
          <h2 id={titulo}>Registrar firma</h2>
          <Ayuda nombre="Cómo registrar una firma pública">
            <p>
              Una firma es el nombre público de quien escribió el contenido. No
              crea una cuenta de acceso. Verifica que no exista antes de
              registrar una nueva.
            </p>
            <p>
              La biografía es opcional. La noticia conserva una copia de la
              autoría por versión.
            </p>
          </Ayuda>
        </header>
        <fieldset disabled={ocupado} className="campos-editoriales">
          <label>
            Nombre público
            <input
              value={nombre}
              maxLength={200}
              required
              onChange={(e) => setNombre(e.target.value)}
            />
          </label>
          <label>
            Biografía (opcional)
            <textarea
              value={bio}
              maxLength={2000}
              onChange={(e) => setBio(e.target.value)}
            />
          </label>
        </fieldset>
        {error && (
          <p role="alert" className="mensaje mensaje-denegada">
            {error}
          </p>
        )}
        <div className="pie-dialogo">
          <button
            type="button"
            disabled={ocupado}
            className="boton-secundario"
            onClick={solicitarCierre}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={ocupado}
            className="boton-principal boton-editorial"
          >
            {ocupado ? "Registrando…" : "Registrar firma"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
