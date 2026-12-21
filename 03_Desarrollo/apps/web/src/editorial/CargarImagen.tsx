import { useEffect, useId, useRef, useState } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import type { ContextoEditorial, Recurso } from "./modelos";
import {
  pesoImagen,
  portadaCompatible,
  validarArchivo,
} from "./validacion-imagen";
import "./carga-imagen.css";
export function CargarImagen({
  cerrar,
  guardada,
  actividad,
  accesoRechazado,
}: ContextoEditorial & {
  cerrar: () => void;
  guardada: (imagen: Recurso) => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vista, setVista] = useState("");
  const [dimensiones, setDimensiones] = useState<{
    ancho: number;
    alto: number;
  } | null>(null);
  const [credito, setCredito] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const operacion = useRef("");
  const bloqueo = useRef(false);
  const turno = useRef(0);
  const control = useRef(new AbortController());
  useEffect(() => {
    control.current = new AbortController();
    const d = dialogo.current;
    const origen = document.activeElement;
    d?.showModal();
    return () => {
      control.current.abort();
      d?.close();
      if (origen instanceof HTMLElement && origen.isConnected) origen.focus();
    };
  }, []);
  useEffect(() => {
    if (!archivo) {
      setVista("");
      return;
    }
    const url = URL.createObjectURL(archivo);
    setVista(url);
    return () => URL.revokeObjectURL(url);
  }, [archivo]);
  async function elegir(f?: File) {
    const actual = ++turno.current;
    setError("");
    setArchivo(null);
    setDimensiones(null);
    operacion.current = "";
    if (!f) return;
    try {
      const d = await validarArchivo(f);
      if (actual !== turno.current) return;
      setArchivo(f);
      setDimensiones(d);
      operacion.current = crypto.randomUUID();
    } catch (e) {
      if (actual === turno.current)
        setError(e instanceof Error ? e.message : "No se pudo leer la imagen.");
    }
  }
  async function subir() {
    if (!archivo || !credito.trim() || bloqueo.current) return;
    bloqueo.current = true;
    setOcupado(true);
    setError("");
    try {
      const datos = new FormData();
      datos.set("archivo", archivo);
      datos.set("credito_origen", credito.trim());
      datos.set("id_operacion", operacion.current);
      const recurso = await apiEditorial<Recurso>(
        "multimedia/imagenes",
        control.current.signal,
        "POST",
        datos,
      );
      actividad();
      guardada(recurso);
      cerrar();
    } catch (e) {
      if (esErrorAcceso(e)) accesoRechazado();
      else setError(mensajeError(e));
    } finally {
      bloqueo.current = false;
      setOcupado(false);
    }
  }
  return (
    <dialog
      ref={dialogo}
      className="dialogo-catalogo carga-original-modal"
      aria-labelledby={titulo}
      onCancel={(e) => {
        e.preventDefault();
        if (!ocupado) cerrar();
      }}
    >
      <div className="cabecera-bloque">
        <h2 id={titulo}>Añadir imagen</h2>
        <button
          type="button"
          className="boton-secundario"
          aria-label="Cerrar"
          disabled={ocupado}
          onClick={cerrar}
        >
          ×
        </button>
      </div>
      <p>
        Se guardará el archivo original, sin conversión ni compresión. JPEG, PNG
        o WebP · máximo 2 MB · mínimo 600 × 600 px.
      </p>
      <label className="campo-editorial">
        Archivo de imagen
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={ocupado}
          onChange={(e) => {
            void elegir(e.target.files?.[0]);
          }}
        />
      </label>
      {archivo && dimensiones && (
        <>
          <img
            src={vista}
            alt="Vista previa del archivo original"
            style={{ maxWidth: "100%", maxHeight: 280, objectFit: "contain" }}
          />
          <p>
            {pesoImagen(archivo.size)} · {dimensiones.ancho} ×{" "}
            {dimensiones.alto} px ·{" "}
            {portadaCompatible(dimensiones.ancho, dimensiones.alto)
              ? "Apta para portada"
              : "Para contenido o galería; la portada requiere 1280 × 720 px y proporción 16:9."}
          </p>
        </>
      )}
      <label className="campo-editorial">
        Crédito de origen
        <input
          value={credito}
          maxLength={500}
          disabled={ocupado}
          onChange={(e) => {
            setCredito(e.target.value);
            operacion.current = crypto.randomUUID();
          }}
        />
      </label>
      {error && (
        <p role="alert" className="mensaje mensaje-denegada">
          {error}
        </p>
      )}
      <div className="acciones-editoriales">
        <button
          type="button"
          className="boton-secundario"
          disabled={ocupado}
          onClick={cerrar}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="boton-principal"
          disabled={ocupado || !archivo || !credito.trim()}
          onClick={() => {
            void subir();
          }}
        >
          {ocupado ? "Guardando…" : "Guardar imagen"}
        </button>
      </div>
    </dialog>
  );
}
