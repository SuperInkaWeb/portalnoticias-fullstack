import { useEffect, useRef, useState } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import type { ContextoEditorial, Noticia, Uso } from "./modelos";
import { formatos } from "./modelos";
import { htmlSeguro, urlImagen, urlVideo } from "./seguridad-html";
import { VideoYoutube } from "./VideoYoutube";
import "./editorial.css";
function ImagenPublicada({ uso }: { uso: Uso }) {
  const src = urlImagen(uso.recurso.ubicacion);
  return src ? (
    <figure className="imagen-previa">
      <img
        src={src}
        alt={uso.texto_alternativo ?? ""}
        loading="lazy"
        referrerPolicy="no-referrer"
      />
      <figcaption>
        {uso.pie && <span>{uso.pie}</span>}
        <small>
          Crédito:{" "}
          {uso.credito || uso.recurso.credito_origen || "Por completar"}
        </small>
      </figcaption>
    </figure>
  ) : null;
}
export function VistaPrevia({
  id,
  papelera = false,
  actividad,
  accesoRechazado,
}: ContextoEditorial & { id: string; papelera?: boolean }) {
  const [noticia, setNoticia] = useState<Noticia | null>(null);
  const [clasificacion, setClasificacion] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setCargando(true);
    setError("");
    setNoticia(null);
    void Promise.all([
      apiEditorial<Noticia>(
        "noticias/" + (papelera ? "papelera/" : "") + id,
        c.signal,
      ),
      apiEditorial<{ id_seccion: string; nombre_seccion: string }[]>(
        "catalogos/secciones",
        c.signal,
      ),
      apiEditorial<{ id_categoria: string; nombre_categoria: string }[]>(
        "catalogos/categorias",
        c.signal,
      ),
    ])
      .then(([n, secciones, categorias]) => {
        if (c.signal.aborted) return;
        const v = n.versiones[0];
        if (!v) throw new Error("Sin versión");
        setNoticia(n);
        setClasificacion(
          [
            secciones.find((s) => s.id_seccion === v.id_seccion)
              ?.nombre_seccion,
            categorias.find((s) => s.id_categoria === v.id_categoria)
              ?.nombre_categoria,
          ]
            .filter(Boolean)
            .join(" / "),
        );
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
  }, [id, papelera, revision, actividad, accesoRechazado]);
  if (cargando)
    return (
      <p className="cargando" role="status">
        Cargando el contenido guardado…
      </p>
    );
  if (!noticia)
    return (
      <div>
        <p role="alert" className="mensaje mensaje-denegada">
          {error || "No se pudo abrir la vista previa."}
        </p>
        <button
          className="boton-secundario"
          onClick={() => setRevision((r) => r + 1)}
        >
          Volver a intentar
        </button>
      </div>
    );
  return <ContenidoPrevio noticia={noticia} clasificacion={clasificacion} />;
}
export function ContenidoPrevio({
  noticia,
  clasificacion,
}: {
  noticia: Noticia;
  clasificacion: string;
}) {
  const [movil, setMovil] = useState(false);
  const v = noticia.versiones[0];
  const imagenes = v.usos_multimedia.filter((u) => u.recurso.tipo === "imagen");
  const portada = imagenes.find((u) => u.funcion === "portada");
  const galeria = imagenes
    .filter((u) => u.funcion === "galeria")
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  const principal = v.usos_multimedia.find(
    (u) => u.funcion === "video_principal",
  );
  const video = urlVideo(principal?.recurso.ubicacion);
  return (
    <section className="vista-previa" aria-label="Vista previa privada">
      <div className="aviso-previa">
        <strong>Vista previa privada · Versión {v.numero}</strong>
        <p>
          Se muestra el contenido guardado. Los cambios sin guardar no aparecen
          aquí. Esta vista no publica ni aprueba la noticia.
        </p>
      </div>
      <div className="controles-previa" aria-label="Ancho de vista previa">
        <button
          className="boton-secundario"
          aria-pressed={!movil}
          onClick={() => setMovil(false)}
        >
          Escritorio
        </button>
        <button
          className="boton-secundario"
          aria-pressed={movil}
          onClick={() => setMovil(true)}
        >
          Móvil
        </button>
      </div>
      <article className={"articulo-previo" + (movil ? " vista-movil" : "")}>
        <div className="marca-previa">Portal de Noticias</div>
        <header>
          <p className="etiqueta">
            {clasificacion || "Clasificación por completar"}
            {v.formato && <> · {formatos[v.formato]}</>}
          </p>
          {v.antetitulo && <p className="antetitulo-previo">{v.antetitulo}</p>}
          <h1>{v.titulo}</h1>
          {v.resumen_breve && (
            <p className="resumen-previo">{v.resumen_breve}</p>
          )}
          <p className="autoria-previa">
            {v.autores.length
              ? v.autores.map((a) => a.nombre_publico_autor).join(" · ")
              : "Firma por completar"}
          </p>
          {v.fecha_hecho && (
            <p className="fecha-previa">
              Fecha del hecho:{" "}
              <time dateTime={v.fecha_hecho.slice(0, 10)}>
                {v.fecha_hecho.slice(0, 10).split("-").reverse().join("/")}
              </time>
            </p>
          )}
        </header>
        {portada && <ImagenPublicada uso={portada} />}
        {v.formato === "video" &&
          (video ? (
            <VideoYoutube
              className="video-previo"
              src={video}
              titulo="Vídeo principal de la noticia"
            />
          ) : (
            <p className="aviso-editorial">Vídeo principal por completar.</p>
          ))}
        {v.cuerpo_html && (
          <div
            className="cuerpo-previo"
            dangerouslySetInnerHTML={{ __html: htmlSeguro(v.cuerpo_html) }}
          />
        )}
        {imagenes
          .filter((u) => u.funcion === "contenido")
          .map((u) => (
            <ImagenPublicada key={u.id_recurso_multimedia} uso={u} />
          ))}
        {v.formato === "galeria" && (
          <section
            className="galeria-previa"
            aria-label="Galería de la noticia"
          >
            <h2>Galería · {galeria.length} imágenes</h2>
            {galeria.map((u) => (
              <ImagenPublicada key={u.id_recurso_multimedia} uso={u} />
            ))}
            {!galeria.length && <p>Imágenes de galería por completar.</p>}
          </section>
        )}
        {v.formato === "columna" && (
          <section className="firmas-columna">
            <h2>Sobre la autoría</h2>
            {v.autores.map((a) => (
              <div key={a.id_firma_editorial}>
                <h3>{a.nombre_publico_autor}</h3>
                {a.biografia && <p>{a.biografia}</p>}
              </div>
            ))}
          </section>
        )}
        {v.fuentes && (
          <section className="fuentes-previas">
            <h2>Fuentes o referencias</h2>
            <p>{v.fuentes}</p>
          </section>
        )}
        {!!v.etiquetas.length && (
          <ul
            className="etiquetas-previas"
            aria-label="Etiquetas de la noticia"
          >
            {v.etiquetas.map((e) => (
              <li key={e.id_etiqueta}>{e.etiqueta.nombre_etiqueta}</li>
            ))}
          </ul>
        )}
      </article>
    </section>
  );
}
export function DialogoVistaPrevia({
  cerrar,
  ...props
}: ContextoEditorial & { id: string; cerrar: () => void }) {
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
      className="dialogo-catalogo dialogo-previa"
      aria-label="Vista previa del contenido guardado"
      onCancel={(e) => {
        e.preventDefault();
        cerrar();
      }}
    >
      <div className="cerrar-biblioteca">
        <button type="button" className="boton-secundario" onClick={cerrar}>
          Volver al formulario
        </button>
      </div>
      <VistaPrevia {...props} />
    </dialog>
  );
}
