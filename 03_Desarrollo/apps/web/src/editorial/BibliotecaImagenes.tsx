import { DatosAlmacenamiento, type SaldoImagenes } from "./Almacenamiento";
import { portadaCompatible } from "./validacion-imagen";
import { Ayuda } from "./Ayuda";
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
  const [saldo, setSaldo] = useState<SaldoImagenes | null>(null);
  const [eliminar, setEliminar] = useState<Recurso | null>(null);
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
    void apiEditorial<SaldoImagenes>("multimedia/almacenamiento", c.signal)
      .then(setSaldo)
      .catch((e: unknown) => {
        if (!c.signal.aborted) {
          if (esErrorAcceso(e)) accesoRechazado();
          else setError(mensajeError(e));
        }
      });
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
            Consulta y reutiliza las imágenes que tú subiste, sin volver a
            cargar el mismo archivo. Otros editores tienen su propia biblioteca.
          </p>
        </div>
      </div>
      {saldo && <DatosAlmacenamiento saldo={saldo} />}
      {eliminar && (
        <EliminarImagen
          imagen={eliminar}
          cerrar={() => setEliminar(null)}
          eliminada={() => {
            setEliminar(null);
            setRevision((r) => r + 1);
            setMensaje("Imagen eliminada. Almacenamiento actualizado.");
          }}
          accesoRechazado={accesoRechazado}
        />
      )}
      <div className="acciones-editoriales">
        <button
          type="button"
          className="boton-principal"
          onClick={() => setCargaAbierta(true)}
        >
          Añadir imagen
        </button>
        <span>Guarda el archivo original, sin conversiones.</span>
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
        <div className="titulo-con-ayuda">
          <h2>Imágenes disponibles</h2>
          <Ayuda nombre="Cómo usar tu biblioteca de imágenes">
            <p>
              Aquí aparecen únicamente las imágenes que tú subiste. Puedes
              reutilizarlas en tus noticias sin cargar de nuevo el archivo.
            </p>
            <p>
              Al añadir una imagen, revisa la preparación automática y registra
              su crédito de origen. El archivo se guarda al confirmar la carga.
            </p>
            <p>
              Al seleccionarla en una noticia, indica si será portada, contenido
              o galería y completa su texto alternativo y crédito editorial.
              Después pulsa Guardar imágenes en la noticia.
            </p>
            <p>
              La biblioteca muestra el peso y si una imagen es apta para portada. Puedes eliminar un archivo cuando no esté referenciado por una noticia; si lo utilizaste durante el periodo vigente, la eliminación confirmada puede devolver cuota.
            </p>
          </Ayuda>
        </div>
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
                    {portadaCompatible(r.ancho_px, r.alto_px)
                      ? "Apta para portada"
                      : "Para contenido o galería"}
                  </small>
                  {!seleccionar && (
                    <button
                      type="button"
                      className="boton-secundario"
                      onClick={() => setEliminar(r)}
                    >
                      Eliminar imagen
                    </button>
                  )}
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

function EliminarImagen({
  imagen,
  cerrar,
  eliminada,
  accesoRechazado,
}: {
  imagen: Recurso;
  cerrar: () => void;
  eliminada: () => void;
  accesoRechazado: () => void;
}) {
  const d = useRef<HTMLDialogElement>(null);
  const [confirmacion, setConfirmacion] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    const modal = d.current;
    const origen = document.activeElement;
    modal?.showModal();
    return () => {
      modal?.close();
      if (origen instanceof HTMLElement) origen.focus();
    };
  }, []);
  async function quitar() {
    if (ocupado) return;
    setOcupado(true);
    try {
      await apiEditorial(
        `multimedia/imagenes/${imagen.id_recurso_multimedia}`,
        new AbortController().signal,
        "DELETE",
        { confirmacion },
      );
      eliminada();
    } catch (e) {
      if (esErrorAcceso(e)) accesoRechazado();
      else setError(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <dialog
      ref={d}
      className="dialogo-catalogo"
      aria-label="Eliminar imagen"
      onCancel={(e) => {
        e.preventDefault();
        if (!ocupado) cerrar();
      }}
    >
      <h2>Eliminar imagen definitivamente</h2>
      <p>
        Solo se permite si no está asociada a noticias, versiones o firmas. La
        eliminación física no se puede deshacer. El saldo se devuelve únicamente
        si corresponde al periodo actual y el proveedor confirma la eliminación.
      </p>
      <p>
        Copia el identificador para confirmar:{" "}
        <code>{imagen.id_recurso_multimedia}</code>
      </p>
      <label className="campo-editorial">
        Identificador de la imagen
        <input
          value={confirmacion}
          onChange={(e) => setConfirmacion(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="acciones-editoriales">
        <button disabled={ocupado} onClick={cerrar}>
          Cancelar
        </button>
        <button
          className="boton-principal"
          disabled={ocupado || confirmacion !== imagen.id_recurso_multimedia}
          onClick={() => {
            void quitar();
          }}
        >
          {ocupado ? "Eliminando…" : "Eliminar definitivamente"}
        </button>
      </div>
    </dialog>
  );
}
