import { useEffect, useState } from "react";
import { apiPublica, mensajePublico } from "./api-publica";
import type { NoticiaPublica, PortadaPublica } from "./api-publica";
import { mostrarFechaEditorial } from "../editorial/propuesta";
import { formatos } from "../editorial/modelos";
import { urlImagen } from "../editorial/seguridad-html";

export function TarjetaPublica({
  noticia: n,
  consulta = "pagina=1&limite=10",
}: {
  noticia: NoticiaPublica;
  consulta?: string;
}) {
  const imagen = n.mostrar_portada_en_tarjeta
    ? urlImagen(n.portada?.url)
    : undefined;
  const href = "#publico/noticia/" + n.slug + "?" + consulta;
  return (
    <article
      className={"tarjeta-publica" + (!imagen ? " tarjeta-sin-foto" : "")}
    >
      {imagen && (
        <a href={href} tabIndex={-1} aria-hidden="true">
          <img
            className="foto-tarjeta-publica"
            src={imagen}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        </a>
      )}
      <div className="texto-tarjeta-publica">
        <p className="categoria-publica">
          {n.seccion?.nombre_seccion ?? "Actualidad"} · {formatos[n.formato]}
        </p>
        <h3>
          <a href={href}>{n.titulo}</a>
        </h3>
        {n.resumen_breve && (
          <p className="resumen-tarjeta-publica">{n.resumen_breve}</p>
        )}
        <p className="firma-tarjeta-publica">
          {n.autores.map((a) => a.nombre_publico_autor).join(" · ")}
        </p>
        <time dateTime={n.publicada_en}>
          {mostrarFechaEditorial(n.publicada_en)} · Ecuador
        </time>
        <a className="leer-publico" href={href} aria-label={"Leer " + n.titulo}>
          Leer noticia <span aria-hidden="true">↗</span>
        </a>
      </div>
    </article>
  );
}
export function PortadaInicio() {
  const [datos, setDatos] = useState<PortadaPublica | null>(null),
    [error, setError] = useState(""),
    [cargando, setCargando] = useState(true),
    [recarga, setRecarga] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setCargando(true);
    setError("");
    void apiPublica<PortadaPublica>("publico/portada", c.signal)
      .then((r) => {
        if (!Array.isArray(r.destacados) || !Array.isArray(r.secciones))
          throw new Error("Respuesta de portada inválida");
        if (!c.signal.aborted) setDatos(r);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(mensajePublico(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setCargando(false);
      });
    return () => c.abort();
  }, [recarga]);
  if (cargando)
    return (
      <p role="status" className="estado-publico">
        Cargando portada…
      </p>
    );
  if (error)
    return (
      <div role="alert" className="estado-publico">
        <p>No se pudo cargar la portada. {error}</p>
        <button
          className="boton-secundario"
          onClick={() => setRecarga((r) => r + 1)}
        >
          Reintentar portada
        </button>
      </div>
    );
  if (!datos) return null;
  const publicaciones = datos.secciones.flatMap((s) => s.noticias);
  const principal =
    datos.destacados[0] ??
    [...publicaciones].sort(
      (a, b) => Date.parse(b.publicada_en) - Date.parse(a.publicada_en),
    )[0];
  const secundarias = datos.destacados.slice(1);
  const dia = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
  const desde = new Date(dia + "T00:00:00-05:00");
  const hoy = new URLSearchParams({
    pagina: "1",
    limite: "10",
    desde: desde.toISOString(),
    hasta: new Date(desde.getTime() + 86400000).toISOString(),
  });
  return (
    <div className="portada-inicio">
      {principal ? (
        <section aria-labelledby="titulo-destacados">
          <h2 id="titulo-destacados">En portada</h2>
          <div
            className={
              "portada-principal" +
              (secundarias.length ? " con-secundarias" : "")
            }
          >
            <div className="noticia-principal">
              <TarjetaPublica noticia={principal} />
            </div>
            {!!secundarias.length && (
              <aside className="mas-destacados" aria-label="Más destacados">
                {secundarias.map((n) => (
                  <TarjetaPublica key={n.id_noticia} noticia={n} />
                ))}
              </aside>
            )}
          </div>
        </section>
      ) : (
        <p className="estado-publico">
          Todavía no hay publicaciones. Las noticias aprobadas aparecerán aquí.
        </p>
      )}
      {principal && (
        <div className="publicado-hoy">
          <div>
            <strong>Publicado hoy</strong>
            <p>Las noticias más recientes de esta edición.</p>
          </div>
          <a href={"#publico?" + hoy.toString()}>
            Ver noticias de hoy <span aria-hidden="true">→</span>
          </a>
        </div>
      )}
      {datos.secciones
        .filter((s) => s.noticias.length)
        .map((s) => (
          <section
            key={s.id_seccion}
            className="bloque-seccion-portada"
            aria-labelledby={"portada-" + s.id_seccion}
          >
            <div className="cabecera-listado-publico">
              <h2 id={"portada-" + s.id_seccion}>{s.nombre_seccion}</h2>
              <a
                href={
                  "#publico?pagina=1&limite=10&id_seccion=" +
                  encodeURIComponent(s.id_seccion)
                }
              >
                Ver sección
              </a>
            </div>
            <div className="rejilla-publica rejilla-seccion-portada">
              {s.noticias.map((n) => (
                <TarjetaPublica
                  key={n.id_noticia}
                  noticia={n}
                  consulta={
                    "pagina=1&limite=10&id_seccion=" +
                    encodeURIComponent(s.id_seccion)
                  }
                />
              ))}
            </div>
          </section>
        ))}
      {principal && (
        <div className="fin-portada">
          <a href="#publico">
            Explorar todas las noticias <span aria-hidden="true">→</span>
          </a>
        </div>
      )}
    </div>
  );
}
