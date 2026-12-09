import { useEffect, useId, useRef, useState } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import { Ayuda } from "./Ayuda";
import type { ContextoEditorial, Recurso } from "./modelos";
import {
  ajustarImagen,
  archivoPreparado,
  explicarPreparacion,
  pesoImagen,
  validarOriginal,
  validarPreparada,
} from "./preparacion-imagen";
import type { ImagenElegida, PreparacionImagen } from "./preparacion-imagen";
import "./carga-imagen.css";

function useVista(archivo: Blob | null) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!archivo) {
      setUrl("");
      return;
    }
    const u = URL.createObjectURL(archivo);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [archivo]);
  return url;
}

export function CargarImagen({
  cerrar,
  guardada,
  actividad,
  accesoRechazado,
}: ContextoEditorial & {
  cerrar: () => void;
  guardada: (imagen: Recurso) => void;
}) {
  const ventana = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  const [original, setOriginal] = useState<File | null>(null);
  const [datos, setDatos] = useState<PreparacionImagen | null>(null);
  const [preparada, setPreparada] = useState<ImagenElegida | null>(null);
  const [credito, setCredito] = useState("");
  const [error, setError] = useState("");
  const [nota, setNota] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [recurso, setRecurso] = useState<Recurso | null>(null);
  const [tipo, setTipo] = useState("image/webp");
  const [calidad, setCalidad] = useState(85);
  const [ancho, setAncho] = useState(1920);
  const [ajustesPendientes, setAjustesPendientes] = useState(false);
  const control = useRef(new AbortController());
  const turno = useRef(0);
  const enviando = useRef(false);
  const fuente = useVista(datos ? original : null);
  const resultado = useVista(preparada?.archivo ?? null);
  useEffect(() => {
    const d = ventana.current;
    const origen = document.activeElement;
    control.current = new AbortController();
    d?.showModal();
    return () => {
      turno.current++;
      control.current.abort();
      d?.close();
      if (origen instanceof HTMLElement && origen.isConnected) origen.focus();
    };
  }, []);
  function fallo(e: unknown) {
    if (esErrorAcceso(e)) accesoRechazado();
    else
      setError(
        e instanceof Error && !("codigo" in e) ? e.message : mensajeError(e),
      );
  }
  async function automatico(archivo: File) {
    const actual = ++turno.current;
    setPreparada(null);
    setError("");
    setAviso("");
    setNota("");
    setDatos(null);
    setOcupado(true);
    setAjustesPendientes(false);
    const problema = validarOriginal(archivo);
    if (problema) {
      setError(problema);
      setOcupado(false);
      return;
    }
    try {
      const cuerpo = new FormData();
      cuerpo.append("archivo", archivo);
      const r = await apiEditorial<PreparacionImagen>(
        "multimedia/imagenes/preparar",
        control.current.signal,
        "POST",
        cuerpo,
      );
      if (actual !== turno.current || control.current.signal.aborted) return;
      const preparada = archivoPreparado(r, archivo.name);
      setDatos(r);
      setPreparada(preparada);
      setNota(explicarPreparacion(r));
      setAviso(r.aviso ?? "");
      setError(validarPreparada(preparada));
      actividad();
    } catch (e) {
      if (actual === turno.current && !control.current.signal.aborted) fallo(e);
    } finally {
      if (actual === turno.current && !control.current.signal.aborted)
        setOcupado(false);
    }
  }
  async function manual() {
    if (!original || ocupado || subiendo || recurso) return;
    const actual = ++turno.current;
    setOcupado(true);
    setError("");
    setAviso("");
    setPreparada(null);
    try {
      const p = await ajustarImagen(original, tipo, calidad, ancho);
      if (actual !== turno.current) return;
      setPreparada(p);
      setAjustesPendientes(false);
      setNota("Ajuste manual realizado en tu navegador.");
      setError(validarPreparada(p));
    } catch (e) {
      if (actual === turno.current) fallo(e);
    } finally {
      if (actual === turno.current) setOcupado(false);
    }
  }
  function usarOriginal() {
    if (
      !original ||
      !datos ||
      datos.conservar_original_permitido === false ||
      ocupado ||
      subiendo ||
      recurso
    )
      return;
    // Una orientación EXIF corregida necesita conservar la copia normalizada.
    const p = {
      archivo: original,
      ancho: datos.original.ancho_px,
      alto: datos.original.alto_px,
    };
    setPreparada(p);
    setAjustesPendientes(false);
    setNota("Elegiste conservar el archivo original.");
    setAviso("");
    setError(validarPreparada(p));
  }
  async function guardar() {
    if (
      !preparada ||
      ajustesPendientes ||
      ocupado ||
      enviando.current ||
      recurso
    )
      return;
    const problema = validarPreparada(preparada);
    if (problema || !credito.trim()) {
      setError(problema || "Indica el crédito de origen antes de guardar.");
      return;
    }
    enviando.current = true;
    setSubiendo(true);
    setError("");
    const cuerpo = new FormData();
    cuerpo.append("archivo", preparada.archivo);
    cuerpo.append("credito_origen", credito.trim());
    try {
      const r = await apiEditorial<Recurso>(
        "multimedia/imagenes",
        control.current.signal,
        "POST",
        cuerpo,
      );
      if (control.current.signal.aborted) return;
      setRecurso(r);
      guardada(r);
      actividad();
    } catch (e) {
      if (!control.current.signal.aborted) {
        fallo(e);
        if (!esErrorAcceso(e))
          setAviso(
            "Si se perdió la respuesta, comprueba la biblioteca antes de repetir la carga.",
          );
      }
    } finally {
      enviando.current = false;
      if (!control.current.signal.aborted) setSubiendo(false);
    }
  }
  const paso = recurso ? 3 : original ? 2 : 1;
  return (
    <dialog
      ref={ventana}
      className="carga-imagen-modal"
      aria-labelledby={titulo}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!enviando.current) cerrar();
      }}
    >
      <header className="carga-imagen-cabecera">
        <div>
          <p>Biblioteca editorial</p>
          <h2 id={titulo}>Añadir imagen</h2>
        </div>
        <div className="carga-imagen-acciones">
          <Ayuda>
            <p>
              El servidor analiza el original con Sharp. Conserva archivos
              livianos o prepara una copia con objetivo de 800 KB. No guarda
              nada en Cloudinary hasta confirmar.
            </p>
            <p>
              Admite JPEG, PNG y WebP estáticos de hasta 10 MB y 20 megapíxeles.
              La salida debe medir al menos 600 × 600 px y pesar hasta 2 MB; las
              portadas requieren además 1200 × 675 px.
            </p>
            <p>
              Revisa texto fino, rostros y detalles antes de guardar. Los
              ajustes manuales se ejecutan en tu navegador; JPEG usa fondo
              blanco cuando hay transparencia.
            </p>
          </Ayuda>
          <button
            type="button"
            className="boton-secundario"
            aria-label="Cerrar carga de imagen"
            disabled={subiendo}
            onClick={cerrar}
          >
            ×
          </button>
        </div>
      </header>
      <div className="carga-imagen-cuerpo">
        <ol className="carga-imagen-pasos" aria-label="Pasos de carga">
          {["Elegir imagen", "Revisar y guardar", "Lista"].map((nombre, i) => (
            <li key={nombre} aria-current={paso === i + 1 ? "step" : undefined}>
              <span>{i + 1}</span>
              {nombre}
            </li>
          ))}
        </ol>
        {!recurso && (
          <>
            <label
              className={
                original
                  ? "carga-imagen-archivo compacta"
                  : "carga-imagen-archivo"
              }
            >
              <strong>
                {original ? "Cambiar imagen" : "Selecciona una imagen"}
              </strong>
              {!original && (
                <span>La prepararemos automáticamente para que pese menos</span>
              )}
              <input
                aria-label="Archivo de imagen"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={ocupado || subiendo}
                onChange={(e) => {
                  const archivo = e.target.files?.[0];
                  if (archivo) {
                    setOriginal(archivo);
                    void automatico(archivo);
                  }
                }}
              />
            </label>
            {!original && (
              <p className="carga-imagen-secundario">
                JPEG, PNG o WebP · Hasta 10 MB y 20 megapíxeles
              </p>
            )}
            {original && (
              <>
                {ocupado && <p role="status">Preparando imagen…</p>}
                <div className="carga-imagen-comparacion">
                  <figure>
                    <h3>Original</h3>
                    {fuente && (
                      <img src={fuente} alt="Vista previa del original" />
                    )}
                    <figcaption>
                      {original.name} · {pesoImagen(original.size)}
                      {datos &&
                        ` · ${datos.original.ancho_px} × ${datos.original.alto_px} px`}
                    </figcaption>
                  </figure>
                  <figure>
                    <h3>Para guardar</h3>
                    {resultado && preparada ? (
                      <>
                        <img
                          src={resultado}
                          alt="Vista previa de la imagen preparada"
                        />
                        <figcaption>
                          {pesoImagen(preparada.archivo.size)} ·{" "}
                          {preparada.ancho} × {preparada.alto} px ·{" "}
                          {preparada.archivo.type.split("/")[1].toUpperCase()}
                        </figcaption>
                        <p className="carga-imagen-ahorro">
                          {preparada.archivo.size < original.size
                            ? `Reducción de peso: ${(100 * (1 - preparada.archivo.size / original.size)).toFixed(1)} %`
                            : preparada.archivo.size === original.size
                              ? "Se conserva el peso original"
                              : "El resultado pesa más que el original"}
                        </p>
                      </>
                    ) : (
                      <p>
                        {ocupado
                          ? "Preparando la imagen…"
                          : "Todavía no hay una versión preparada"}
                      </p>
                    )}
                  </figure>
                </div>
                {nota && (
                  <p role="status" className="carga-imagen-secundario">
                    {nota}
                  </p>
                )}
                <details>
                  <summary>
                    Ajustar imagen <span>Formato, calidad y tamaño</span>
                  </summary>
                  <fieldset disabled={ocupado || subiendo || !datos}>
                    <legend>Opciones de preparación</legend>
                    <div className="carga-imagen-opciones">
                      <label>
                        Formato
                        <select
                          value={tipo}
                          onChange={(e) => {
                            setTipo(e.target.value);
                            setAjustesPendientes(true);
                          }}
                        >
                          <option value="image/webp">WebP</option>
                          <option value="image/jpeg">JPEG</option>
                          <option value="image/png">PNG</option>
                        </select>
                      </label>
                      <label>
                        Calidad:{" "}
                        {tipo === "image/png"
                          ? "No se aplica a PNG"
                          : `${calidad} %`}
                        <input
                          type="range"
                          min="50"
                          max="95"
                          value={calidad}
                          disabled={tipo === "image/png"}
                          onChange={(e) => {
                            setCalidad(Number(e.target.value));
                            setAjustesPendientes(true);
                          }}
                        />
                      </label>
                      <label>
                        Ancho máximo
                        <select
                          value={ancho}
                          onChange={(e) => {
                            setAncho(Number(e.target.value));
                            setAjustesPendientes(true);
                          }}
                        >
                          <option value={0}>Conservar dimensiones</option>
                          <option value={1280}>1280 px</option>
                          <option value={1920}>1920 px</option>
                          <option value={2560}>2560 px</option>
                        </select>
                      </label>
                    </div>
                    <p className="carga-imagen-secundario">
                      Conserva la proporción, sin recortar ni ampliar. Los
                      cambios se aplican al pulsar «Aplicar ajustes»; hasta
                      entonces se conserva la vista preparada.
                    </p>
                    <div className="carga-imagen-acciones">
                      <button
                        type="button"
                        className="boton-secundario"
                        onClick={() => void manual()}
                      >
                        Aplicar ajustes
                      </button>
                      <button
                        type="button"
                        className="boton-secundario"
                        disabled={
                          !datos || datos.conservar_original_permitido === false
                        }
                        onClick={usarOriginal}
                      >
                        Usar original
                      </button>
                      <button
                        type="button"
                        className="boton-secundario"
                        onClick={() => void automatico(original)}
                      >
                        Volver al automático
                      </button>
                    </div>
                  </fieldset>
                </details>
                <label className="carga-imagen-credito">
                  Crédito de origen
                  <input
                    maxLength={500}
                    value={credito}
                    disabled={subiendo}
                    placeholder="Ej.: Fotografía de María Pérez"
                    onChange={(e) => setCredito(e.target.value)}
                  />
                </label>
                <p className="carga-imagen-secundario">
                  Autor o procedencia. Se guardará junto con la imagen.
                </p>
              </>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="mensaje mensaje-denegada">
            {error}
          </p>
        )}
        {ajustesPendientes && (
          <p role="status" className="mensaje">
            Tienes ajustes sin aplicar. Pulsa «Aplicar ajustes» o vuelve al
            automático antes de guardar.
          </p>
        )}
        {aviso && (
          <p role="status" className="mensaje">
            {aviso}
          </p>
        )}
        {recurso && (
          <section role="status">
            <h3>Ya está en tu biblioteca</h3>
            <p>
              {pesoImagen(recurso.tamano_bytes ?? 0)} · {recurso.ancho_px} ×{" "}
              {recurso.alto_px} px · {recurso.credito_origen}
            </p>
            <p>
              No se ha publicado ni añadido a una noticia. Ya puedes
              seleccionarla desde la biblioteca.
            </p>
          </section>
        )}
      </div>
      <footer className="carga-imagen-pie">
        <span>
          {recurso
            ? "Guardada en Cloudinary"
            : original
              ? "Se guardará en Cloudinary al confirmar"
              : "Tu original se conserva en tu equipo"}
        </span>
        <div className="carga-imagen-acciones">
          <button
            type="button"
            className="boton-secundario"
            disabled={subiendo}
            onClick={cerrar}
          >
            {recurso ? "Listo" : "Cancelar"}
          </button>
          {original && !recurso && (
            <button
              type="button"
              className="boton-principal"
              disabled={
                ocupado ||
                subiendo ||
                ajustesPendientes ||
                !preparada ||
                !!validarPreparada(preparada)
              }
              onClick={() => void guardar()}
            >
              {subiendo ? "Guardando…" : "Guardar en biblioteca"}
            </button>
          )}
        </div>
      </footer>
    </dialog>
  );
}
