import { useEffect, useState } from "react";
import { apiPublica, mensajePublico } from "./api-publica";
import type { NoticiaPublica, PortadaPublica } from "./api-publica";
import { mostrarFechaEditorial } from "../editorial/propuesta";
import { formatos } from "../editorial/modelos";
import { urlImagen } from "../editorial/seguridad-html";

export function TarjetaPublica({
  noticia: n,
  consulta = "pagina=1&limite=10",
  compacta = false,
}: {
  noticia: NoticiaPublica;
  consulta?: string;
  compacta?: boolean;
}) {
  const [imagenFallida, setImagenFallida] = useState<string | undefined>();
  const imagen = n.mostrar_portada_en_tarjeta
    ? urlImagen(n.portada?.url)
    : undefined;
  const href = "#publico/noticia/" + n.slug + "?" + consulta;
  const mostrarImagen = imagen && imagen !== imagenFallida;
  return (
    <article
      className={"tarjeta-publica" + (compacta ? " tarjeta-portada-compacta" : "") + (!mostrarImagen ? " tarjeta-sin-foto" : "")}
    >
      {mostrarImagen && (
          <img
            className="foto-tarjeta-publica"
            src={imagen}
            alt={n.portada?.texto_alternativo ?? ""}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImagenFallida(imagen)}
          />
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
          {mostrarFechaEditorial(n.publicada_en)} · Perú
        </time>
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
  const publicaciones = datos.secciones.flatMap((s) => s.noticias).sort(
    (a, b) => Date.parse(b.publicada_en) - Date.parse(a.publicada_en),
  );
  const principal =
    datos.destacados[0] ??
    publicaciones[0];
  const secundarios = new Map(publicaciones.map(n => [n.id_noticia, n]));
  if (principal) secundarios.delete(principal.id_noticia);
  const hayMasDestacados = datos.destacados.length > 1;
  const secundarias = hayMasDestacados
    ? datos.destacados.slice(1)
    : [...secundarios.values()].slice(0, 3);
  const idsSecundarias = new Set(secundarias.map((n) => n.id_noticia));
  return (
    <div className="portada-inicio">
      {principal ? (
        <section aria-labelledby="titulo-destacados">
          <h1 id="titulo-destacados">Destacadas</h1>
          <div className="portada-principal">
            <div className="noticia-principal">
              <TarjetaPublica noticia={principal} />
            </div>
          </div>
        </section>
      ) : (
        <p className="estado-publico">
          Todavía no hay publicaciones. Las noticias aprobadas aparecerán aquí.
        </p>
      )}
      {!!secundarias.length && (
        <section className="bloque-secundarias" aria-labelledby="titulo-secundarias">
          <div className="cabecera-listado-publico">
            <h2 id="titulo-secundarias">{hayMasDestacados ? "Más destacados" : "Últimas noticias"}</h2>
            <a href="#publico">Ver todas <span aria-hidden="true">→</span></a>
          </div>
          <div className="rejilla-publica rejilla-seccion-portada">
            {secundarias.map((n) => <TarjetaPublica key={n.id_noticia} noticia={n} compacta />)}
          </div>
        </section>
      )}
      {datos.secciones
        .filter((s) => s.noticias.length)
        .map((s) => ({
          ...s,
          noticias: s.noticias.filter((n) => !idsSecundarias.has(n.id_noticia)),
        }))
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
            {!!s.noticias.length && <div className="rejilla-publica rejilla-seccion-portada">
              {s.noticias.map((n) => (
                <TarjetaPublica
                  key={n.id_noticia}
                  noticia={n}
                  compacta
                  consulta={
                    "pagina=1&limite=10&id_seccion=" +
                    encodeURIComponent(s.id_seccion)
                  }
                />
              ))}
            </div>}
          </section>
        ))}
    </div>
  );
}
