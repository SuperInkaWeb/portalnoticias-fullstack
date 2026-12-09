import { useEffect, useRef, useState } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import type { ContextoEditorial, Recurso } from "./modelos";
import { CargarImagen } from "./CargarImagen";
import { urlImagen } from "./seguridad-html";
import "./editorial.css";
type PaginaImagenes = {
  pagina: number;
  total: number;
  total_paginas: number;
  elementos: Recurso[];
};
export function BibliotecaImagenes({
  actividad,
  accesoRechazado,
  seleccionar,
}: ContextoEditorial & { seleccionar?: (recurso: Recurso) => void }) {
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<PaginaImagenes | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [cargando, setCargando] = useState(true);
  const [cargaAbierta, setCargaAbierta] = useState(false);
  const subiendo = cargaAbierta;
  useEffect(() => {
    const c = new AbortController();
    setCargando(true);
    setError("");
    void apiEditorial<PaginaImagenes>(
      "multimedia/imagenes?pagina=" + pagina + "&limite=12",
      c.signal,
    )
      .then((p) => {
        if (c.signal.aborted) return;
        if (pagina > Math.max(1, p.total_paginas)) {
          setPagina(Math.max(1, p.total_paginas));
          return;
        }
        setDatos(p);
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
  }, [pagina, revision, actividad, accesoRechazado]);
  return (
    <section
      className="editorial biblioteca"
      aria-labelledby="titulo-biblioteca"
    >
      <div className="titulo-editorial">
        <div>
          <span className="etiqueta">Tu biblioteca personal</span>
          <h1 id="titulo-biblioteca">Biblioteca de imágenes</h1>
          <p>
            Consulta y reutiliza las imágenes que tú subiste, sin volver a cargar
            el mismo archivo. Otros editores tienen su propia biblioteca.
          </p>
        </div>
      </div>
      <div className="acciones-editoriales">
        <button
          type="button"
          className="boton-principal"
          onClick={() => setCargaAbierta(true)}
        >
          Añadir imagen
        </button>
        <span>Prepara y revisa una copia antes de guardarla.</span>
      </div>
      {cargaAbierta && (
        <CargarImagen
          actividad={actividad}
          accesoRechazado={accesoRechazado}
          cerrar={() => setCargaAbierta(false)}
          guardada={() => {
            setPagina(1);
            setRevision((r) => r + 1);
            setMensaje(
              "Imagen subida a la biblioteca. Ya puedes seleccionarla para una noticia.",
            );
          }}
        />
      )}
      {mensaje && (
        <p className="mensaje" role="status">
          {mensaje}
        </p>
      )}
      <div className="cabecera-bloque">
        <h2>Imágenes disponibles</h2>
        <button
          type="button"
          className="boton-secundario"
          disabled={cargando || subiendo}
          onClick={() => setRevision((r) => r + 1)}
        >
          Actualizar biblioteca
        </button>
      </div>
      {cargando && (
        <p role="status" className="cargando">
          Cargando imágenes…
        </p>
      )}
      {error && (
        <p role="alert" className="mensaje mensaje-denegada">
          {error}
        </p>
      )}
      {!cargando && !error && datos && (
        <>
          <p role="status">
            {datos.total}{" "}
            {datos.total === 1 ? "imagen disponible" : "imágenes disponibles"}
          </p>
          <div className="rejilla-imagenes">
            {datos.elementos.map((r) => (
              <article className="tarjeta-imagen" key={r.id_recurso_multimedia}>
                {urlImagen(r.ubicacion) && (
                  <img src={urlImagen(r.ubicacion)} alt="" loading="lazy" />
                )}
                <div>
                  <h3>{r.credito_origen || "Crédito por consultar"}</h3>
                  <p>
                    {r.ancho_px} × {r.alto_px} px ·{" "}
                    {r.tamano_bytes
                      ? Math.round(r.tamano_bytes / 1000) + " KB"
                      : "Tamaño no disponible"}
                  </p>
                  <small>
                    {(r.ancho_px ?? 0) >= 1200 && (r.alto_px ?? 0) >= 675
                      ? "Apta para portada"
                      : "Para contenido o galería"}
                  </small>
                  {seleccionar && (
                    <button
                      type="button"
                      className="boton-secundario"
                      disabled={subiendo}
                      aria-label={
                        "Seleccionar imagen " +
                        (r.credito_origen || r.id_recurso_multimedia)
                      }
                      onClick={() => seleccionar(r)}
                    >
                      Seleccionar imagen
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
          {!datos.total && (
            <p className="temas-vacios">
              Todavía no hay imágenes. Puedes añadir la primera con el botón
              Añadir imagen.
            </p>
          )}
          {datos.total_paginas > 1 && (
            <nav
              className="paginacion-temas"
              aria-label="Paginación de imágenes"
            >
              <button
                className="boton-secundario"
                disabled={pagina <= 1 || subiendo}
                onClick={() => setPagina((p) => p - 1)}
              >
                Anterior
              </button>
              <span>
                Página {datos.pagina} de {datos.total_paginas}
              </span>
              <button
                className="boton-secundario"
                disabled={pagina >= datos.total_paginas || subiendo}
                onClick={() => setPagina((p) => p + 1)}
              >
                Siguiente
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
export function SeleccionarImagen({
  cerrar,
  seleccionar,
  ...contexto
}: ContextoEditorial & {
  cerrar: () => void;
  seleccionar: (recurso: Recurso) => void;
}) {
  const ventana = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ventana.current;
    const origen = document.activeElement;
    d?.showModal();
    return () => {
      d?.close();
      if (origen instanceof HTMLElement && origen.isConnected) origen.focus();
    };
  }, []);
  return (
    <dialog
      ref={ventana}
      className="dialogo-catalogo dialogo-biblioteca"
      aria-label="Seleccionar imagen de biblioteca"
      onCancel={(e) => {
        e.preventDefault();
        cerrar();
      }}
    >
      <div className="cerrar-biblioteca">
        <button type="button" className="boton-secundario" onClick={cerrar}>
          Cerrar biblioteca
        </button>
      </div>
      <BibliotecaImagenes {...contexto} seleccionar={seleccionar} />
    </dialog>
  );
}
