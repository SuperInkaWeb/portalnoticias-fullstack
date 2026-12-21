import { PublicidadPublica } from "../publicidad/PublicidadPublica";
import { ConfiguracionPublicaContext, LogoPortal, useConfiguracionPublica } from "../configuracion/publica";
import { IconoRed } from "../configuracion/IconoRed";
import { DESFASE_LIMA, MILISEGUNDOS_DIA } from "../zona-horaria";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { App } from "../App";
import { apiPublica, ErrorPublico, mensajePublico } from "./api-publica";
import type {
  DetallePublico,
  ImagenPublica,
  PaginaPublica,
} from "./api-publica";
import { formatos } from "../editorial/modelos";
import { mostrarFechaEditorial } from "../editorial/propuesta";
import { htmlSeguro, urlImagen, urlVideo } from "../editorial/seguridad-html";
import { VideoYoutube } from "../editorial/VideoYoutube";
import "./publico.css";
import { PortadaInicio, TarjetaPublica } from "./PortadaInicio";
import { useMetadatosPublicos } from "./metadatos";
import { MuestrasBotones } from "../diseno/MuestrasBotones";
import { MuestrasBarra } from "../diseno/MuestrasBarra";

function useRuta() {
  const [ruta, setRuta] = useState(window.location.hash);
  useEffect(() => {
    let activo = true;
    // Dejar que el panel confirme o cancele la salida antes de desmontarlo.
    const navegar = () =>
      queueMicrotask(() => {
        if (activo) setRuta(window.location.hash);
      });
    window.addEventListener("hashchange", navegar);
    return () => {
      activo = false;
      window.removeEventListener("hashchange", navegar);
    };
  }, []);
  return ruta;
}
export function Portal() {
  const ruta = useRuta();
  if (ruta === "#botones") return <MuestrasBotones />;
  if (ruta === "#barra-lateral") return <MuestrasBarra />;
  const errorAcceso = new URLSearchParams(window.location.search).get("acceso");
  const inicioPublico =
    (ruta === "" || ruta === "#") &&
    !["denegado", "error"].includes(errorAcceso ?? "");
  return inicioPublico || /^#publico(?:[/?]|$)/.test(ruta) ? (
    <PortalPublico ruta={ruta} />
  ) : (
    <App />
  );
}
type Filtros = {
  seccion: string;
  categoria: string;
  formato: string;
  q: string;
  periodo: string;
  desde: string;
  hasta: string;
};
function fechaLima(valor: string | null, fin = false) {
  if (!valor) return "";
  const instante = Date.parse(valor);
  return Number.isFinite(instante)
    ? new Date(instante - 5 * 3600000 - (fin ? 1 : 0))
        .toISOString()
        .slice(0, 10)
    : "";
}
function filtrosRuta(ruta: string) {
  const q = new URLSearchParams(ruta.split("?")[1] ?? "");
  return {
    seccion: q.get("id_seccion") ?? "",
    categoria: q.get("id_categoria") ?? "",
    formato: q.get("formato") ?? "",
    q: q.get("q") ?? "",
    periodo:
      q.get("periodo") ??
      (q.has("desde") || q.has("hasta") ? "personalizado" : ""),
    desde: fechaLima(q.get("desde")),
    hasta: fechaLima(q.get("hasta"), true),
  };
}
function consultaPublica(f: Filtros, pagina = 1) {
  const q = new URLSearchParams({ pagina: String(pagina), limite: "10" });
  if (f.seccion) q.set("id_seccion", f.seccion);
  if (f.categoria) q.set("id_categoria", f.categoria);
  if (f.formato) q.set("formato", f.formato);
  if (f.q.trim()) q.set("q", f.q.trim());
  if (f.periodo && f.periodo !== "personalizado") q.set("periodo", f.periodo);
  if (f.periodo === "personalizado") {
    if (f.desde)
      q.set(
        "desde",
        new Date(f.desde + ("T00:00:00" + DESFASE_LIMA)).toISOString(),
      );
    if (f.hasta)
      q.set(
        "hasta",
        new Date(
          new Date(f.hasta + ("T00:00:00" + DESFASE_LIMA)).getTime() +
            MILISEGUNDOS_DIA,
        ).toISOString(),
      );
  }
  return q.toString();
}
function PortalPublico({ ruta }: { ruta: string }) {
  const configuracion = useConfiguracionPublica();
  const legal = ruta === '#publico/privacidad' ? 'privacidad' : ruta === '#publico/terminos' ? 'terminos' : null;
  const slug = ruta
    .split("?")[0]
    .match(/^#publico\/noticia\/([a-z0-9-]+)$/)?.[1];
  const consulta = consultaPublica(filtrosRuta(ruta), paginaRuta(ruta));
  const detalle = ruta.startsWith("#publico/noticia/");
  const esInicio = !ruta || ruta === "#";
  const listadoValido = /^#publico(?:\/buscar)?(?:\?[^#]*)?$/.test(ruta);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const principal = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!menuAbierto) return;
    function cerrarConEscape(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      setMenuAbierto(false);
      menu.current?.focus();
    }
    document.addEventListener("keydown", cerrarConEscape);
    return () => document.removeEventListener("keydown", cerrarConEscape);
  }, [menuAbierto]);
  useEffect(() => {
    setMenuAbierto(false);
    if (ruta.startsWith("#publico/buscar"))
      principal.current
        ?.querySelector<HTMLInputElement>('input[type="search"]')
        ?.focus();
    else principal.current?.focus();
    window.scrollTo(0, 0);
  }, [ruta]);
  return (
    <ConfiguracionPublicaContext.Provider value={configuracion}><div className="portal-publico">
      <a
        href="#contenido-publico"
        className="saltar"
        onClick={(e) => {
          e.preventDefault();
          principal.current?.focus();
        }}
      >
        Ir al contenido
      </a>
      <header className="cabecera-publica">
        <span className="edicion-publica">Edición de hoy · Perú</span>
        <a className="marca-publica" href="/">
          <LogoPortal url={configuracion.logo_url} />
          <span>
            {configuracion.nombre_portal}<small>{configuracion.lema}</small>
          </span>
        </a>
        <a className="boton-secundario ingreso-publico" href="#personal">
          Ingreso del personal <span aria-hidden="true">↗</span>
        </a>
        <button ref={menu} type="button" className="boton-secundario alternar-menu-publico"
          aria-expanded={menuAbierto} aria-controls="menu-publico"
          onClick={() => setMenuAbierto(!menuAbierto)}>Menú</button>
        <nav id="menu-publico" aria-label="Menú público" className="menu-publico" hidden={!menuAbierto}>
          <a href="#publico" onClick={() => setMenuAbierto(false)}>Todas las noticias</a>
          <a href="#personal">Ingreso del personal</a>
        </nav>
      </header>
      <div className="barra-publica">
        <nav aria-label="Noticias públicas" className="navegacion-publica">
          <a href="/" aria-current={esInicio ? "page" : undefined}>Portada</a>
          <a href="#publico" aria-current={ruta === "#publico" ? "page" : undefined}>Todas las noticias</a>
          <a href="#publico/buscar" aria-current={ruta.startsWith("#publico/buscar") ? "page" : undefined}>Buscar</a>
        </nav>
        {(esInicio || listadoValido || !!slug) && <SeccionesPublicas ruta={ruta} />}
      </div>
      <main ref={principal} id="contenido-publico" tabIndex={-1}>
        <PublicidadPublica
          ruta={ruta}
          habilitado={esInicio || listadoValido || !!slug}
          sugerir={configuracion.sugerir_publicidad}
        >
          {legal ? (
            <PaginaLegal titulo={legal === 'privacidad' ? 'Política de privacidad' : 'Términos y condiciones'} texto={legal === 'privacidad' ? configuracion.politica_privacidad : configuracion.terminos_condiciones} />
          ) : detalle ? (
            <LecturaPublica
              key={slug ?? ruta}
              slug={slug ?? ""}
              volver={"#publico?" + consulta}
            />
          ) : esInicio ? (
            <InicioPublico />
          ) : listadoValido ? (
            <ListadoPublico key={ruta} ruta={ruta} />
          ) : (
            <RutaPublicaInvalida />
          )}
        </PublicidadPublica>
      </main>
      <footer className="pie-publico">
        <a className="marca-pie-publico" href="/">{configuracion.nombre_portal}</a>
        <p>{configuracion.descripcion_institucional || 'Información y voces de la comunidad.'}</p>
        <nav aria-label="Contacto e información legal">
        {configuracion.correo_contacto && <a href={'mailto:' + configuracion.correo_contacto}>{configuracion.correo_contacto}</a>}
        {configuracion.telefono_contacto && <a href={'tel:' + configuracion.telefono_contacto.replace(/[^+\d]/g, '')}>{configuracion.telefono_contacto}</a>}
        {configuracion.enlaces_sociales.map((red, i) => {
          const tieneIcono = !!red.icono && red.icono !== "generico";
          return <a className={tieneIcono ? "red-social-publica" : undefined} key={i} href={red.url} target="_blank" rel="noopener noreferrer" aria-label={red.titulo} title={red.titulo}>{tieneIcono ? <IconoRed icono={red.icono} /> : red.titulo}</a>;
        })}
        <a href="#publico/privacidad">Política de privacidad</a><a href="#publico/terminos">Términos y condiciones</a>
        </nav>
      </footer>
    </div></ConfiguracionPublicaContext.Provider>
  );
}
function PaginaLegal({ titulo, texto }: { titulo: string; texto: string | null }) {
  useMetadatosPublicos({ titulo, descripcion: titulo, noIndexar: !texto });
  return <section><h1>{titulo}</h1><div style={{ whiteSpace: 'pre-wrap' }}>{texto || 'Contenido pendiente de configuración.'}</div></section>;
}
function InicioPublico() {
  useMetadatosPublicos({
    titulo: "Portada",
    descripcion: "Destacados y noticias por sección del Portal de Noticias.",
  });
  return <PortadaInicio />;
}
function SeccionesPublicas({ ruta }: { ruta: string }) {
  const [secciones, setSecciones] = useState<
    { id_seccion: string; nombre_seccion: string }[]
  >([]);
  useEffect(() => {
    const c = new AbortController();
    void apiPublica<typeof secciones>("catalogos/secciones", c.signal)
      .then((s) => {
        if (!c.signal.aborted && Array.isArray(s)) setSecciones(s);
      })
      .catch(() => {});
    return () => c.abort();
  }, []);
  if (!secciones.length) return null;
  const actual = filtrosRuta(ruta).seccion;
  return (
    <nav className="barra-secciones" aria-label="Secciones de noticias">
      {secciones.map((s) => (
        <a
          key={s.id_seccion}
          href={
            "#publico?pagina=1&limite=10&id_seccion=" +
            encodeURIComponent(s.id_seccion)
          }
          aria-current={actual === s.id_seccion ? "page" : undefined}
        >
          {s.nombre_seccion}
        </a>
      ))}
    </nav>
  );
}
function RutaPublicaInvalida() {
  useMetadatosPublicos({
    titulo: "Página no disponible",
    descripcion: "La dirección solicitada no corresponde a una página pública.",
    noIndexar: true,
  });
  return (
    <section className="estado-publico">
      <h1>Esta página no está disponible</h1>
      <p>Revisa la dirección o consulta las noticias disponibles.</p>
      <a href="/">Volver a la portada</a>
    </section>
  );
}
function paginaRuta(ruta: string) {
  const valor = Number(
    new URLSearchParams(ruta.split("?")[1] ?? "").get("pagina") ?? 1,
  );
  return Number.isInteger(valor) && valor >= 1 && valor <= 999999 ? valor : 1;
}
function Imagen({ imagen }: { imagen: ImagenPublica }) {
  const src = urlImagen(imagen.url);
  return src ? (
    <figure className="foto-publica">
      <img
        src={src}
        alt={imagen.texto_alternativo ?? ""}
        loading="lazy"
        referrerPolicy="no-referrer"
      />
      {(imagen.pie || imagen.credito) && (
        <figcaption>
          {imagen.pie && <span>{imagen.pie}</span>}
          {imagen.credito && <small>Crédito: {imagen.credito}</small>}
        </figcaption>
      )}
    </figure>
  ) : null;
}
export function ListadoPublico({ ruta }: { ruta: string }) {
  const [filtros, setFiltros] = useState(() => filtrosRuta(ruta)),
    [datos, setDatos] = useState<PaginaPublica | null>(null),
    [error, setError] = useState(""),
    [cargando, setCargando] = useState(true),
    [recarga, setRecarga] = useState(0);
  const busqueda = ruta.startsWith("#publico/buscar");
  const [mostrarFiltros, setMostrarFiltros] = useState(
    () =>
      !filtrosRuta(ruta).seccion ||
      !!(
        filtrosRuta(ruta).q ||
        filtrosRuta(ruta).categoria ||
        filtrosRuta(ruta).formato ||
        filtrosRuta(ruta).periodo
      ),
  );
  const [secciones, setSecciones] = useState<
      { id_seccion: string; nombre_seccion: string }[]
    >([]),
    [categorias, setCategorias] = useState<
      { id_categoria: string; id_seccion: string; nombre_categoria: string }[]
    >([]),
    [errorCatalogos, setErrorCatalogos] = useState(false),
    [catalogosCargados, setCatalogosCargados] = useState(false);
  const filtrosAplicados = filtrosRuta(ruta),
    pagina = paginaRuta(ruta),
    consulta = consultaPublica(filtrosAplicados, pagina);
  useEffect(() => {
    const c = new AbortController();
    setCargando(true);
    setError("");
    setDatos(null);
    void apiPublica<PaginaPublica>("publico/noticias?" + consulta, c.signal)
      .then((r) => {
        if (c.signal.aborted) return;
        if (pagina > Math.max(1, r.total_paginas)) {
          window.location.hash =
            "#publico?" +
            consultaPublica(filtrosAplicados, Math.max(1, r.total_paginas));
          return;
        }
        setDatos(r);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(mensajePublico(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setCargando(false);
      });
    return () => c.abort();
  }, [consulta, recarga]);
  useEffect(() => {
    const c = new AbortController();
    setErrorCatalogos(false);
    void Promise.all([
      apiPublica<typeof secciones>("catalogos/secciones", c.signal),
      apiPublica<typeof categorias>("catalogos/categorias", c.signal),
    ])
      .then(([s, cat]) => {
        if (!c.signal.aborted) {
          setSecciones(s);
          setCategorias(cat);
          setCatalogosCargados(true);
        }
      })
      .catch(() => {
        if (!c.signal.aborted) setErrorCatalogos(true);
      });
    return () => c.abort();
  }, [recarga]);
  const seccionActual =
    secciones.find((s) => s.id_seccion === filtrosAplicados.seccion) ??
    datos?.elementos.find(
      (n) => n.seccion?.id_seccion === filtrosAplicados.seccion,
    )?.seccion;
  const seccionInexistente =
    !!filtrosAplicados.seccion &&
    catalogosCargados &&
    !seccionActual &&
    datos?.total === 0;
  const tituloListado = filtrosAplicados.q
    ? "Resultados de búsqueda"
    : filtrosAplicados.seccion
      ? seccionInexistente
        ? "Sección no disponible"
        : (seccionActual?.nombre_seccion ?? "Noticias de esta sección")
      : "Noticias";
  useMetadatosPublicos({
    titulo: tituloListado + (pagina > 1 ? " · Página " + pagina : ""),
    descripcion: seccionActual
      ? `Noticias de ${seccionActual.nombre_seccion}. Consulta las publicaciones más recientes del Portal de Noticias.`
      : "Noticias de actualidad, cultura y comunidad. Consulta las publicaciones del Portal de Noticias.",
    noIndexar:
      !!filtrosAplicados.q ||
      seccionInexistente ||
      !!error ||
      (!!filtrosAplicados.seccion && !seccionActual),
  });
  function aplicar(e: FormEvent) {
    e.preventDefault();
    window.location.hash =
      (busqueda ? "#publico/buscar?" : "#publico?") + consultaPublica(filtros);
  }
  return (
    <section className="listado-publico" aria-labelledby="titulo-publico">
      <div className="entrada-publica">
        {filtrosAplicados.seccion && (
          <nav className="ruta-publica" aria-label="Ubicación">
            <a href="/">Portada</a>
            <span aria-hidden="true"> / </span>
            <span aria-current="page">{tituloListado}</span>
          </nav>
        )}
        <span className="antetitulo-publico">
          Actualidad · Cultura · Comunidad
        </span>
        <h1 id="titulo-publico">
          {filtrosAplicados.q
            ? "Resultados de búsqueda"
            : filtrosAplicados.seccion
              ? tituloListado
              : busqueda
                ? "Buscar noticias"
                : "Todas las noticias"}
        </h1>
        <p>
          {filtrosAplicados.q
            ? `Buscaste «${filtrosAplicados.q}». Los resultados se ordenan por relevancia.`
            : filtrosAplicados.seccion
              ? seccionInexistente
                ? "Esta sección no está disponible. Puedes consultar las demás noticias."
                : "Consulta las publicaciones de esta sección, de la más reciente a la más antigua."
              : "Explora las últimas noticias y las voces que forman parte de nuestra comunidad."}
        </p>
      </div>
      <div className="cabecera-listado-publico">
        <h2>{filtrosAplicados.q ? "Resultados" : "Últimas noticias"}</h2>
        <button
          className="boton-secundario"
          disabled={cargando}
          onClick={() => setRecarga((x) => x + 1)}
        >
          Actualizar noticias
        </button>
      </div>
      {filtrosAplicados.seccion && (
        <button
          type="button"
          className="boton-secundario filtro-seccion"
          aria-expanded={mostrarFiltros}
          aria-controls="filtros-del-listado"
          onClick={() => setMostrarFiltros((v) => !v)}
        >
          {mostrarFiltros ? "Ocultar filtros" : "Filtrar esta sección"}
        </button>
      )}
      <form
        id="filtros-del-listado"
        hidden={!mostrarFiltros}
        className="filtros-publicos"
        aria-label="Filtrar noticias públicas"
        onSubmit={aplicar}
      >
        <label className="busqueda-publica">
          Buscar noticias
          <input
            type="search"
            autoFocus={busqueda}
            maxLength={200}
            value={filtros.q}
            placeholder="Escribe un tema o palabras clave"
            onChange={(e) => setFiltros({ ...filtros, q: e.target.value })}
          />
        </label>
        <label>
          Sección
          <select
            value={filtros.seccion}
            onChange={(e) =>
              setFiltros({ ...filtros, seccion: e.target.value, categoria: "" })
            }
          >
            <option value="">Todas las secciones</option>
            {secciones.map((s) => (
              <option key={s.id_seccion} value={s.id_seccion}>
                {s.nombre_seccion}
              </option>
            ))}
          </select>
        </label>
        <label>
          Categoría
          <select
            value={filtros.categoria}
            onChange={(e) =>
              setFiltros({ ...filtros, categoria: e.target.value })
            }
          >
            <option value="">Todas las categorías</option>
            {categorias
              .filter(
                (c) => !filtros.seccion || c.id_seccion === filtros.seccion,
              )
              .map((c) => (
                <option key={c.id_categoria} value={c.id_categoria}>
                  {c.nombre_categoria}
                </option>
              ))}
          </select>
        </label>
        <label>
          Formato
          <select
            value={filtros.formato}
            onChange={(e) =>
              setFiltros({ ...filtros, formato: e.target.value })
            }
          >
            <option value="">Todos los formatos</option>
            {Object.entries(formatos).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Fecha de publicación
          <select
            value={filtros.periodo}
            onChange={(e) =>
              setFiltros({
                ...filtros,
                periodo: e.target.value,
                desde: "",
                hasta: "",
              })
            }
          >
            <option value="">Cualquier fecha</option>
            <option value="24h">Últimas 24 horas</option>
            <option value="7d">Últimos 7 días</option>
            <option value="30d">Últimos 30 días</option>
            <option value="personalizado">Rango de fechas</option>
          </select>
        </label>
        {filtros.periodo === "personalizado" && (
          <>
            <label>
              Desde
              <input
                type="date"
                value={filtros.desde}
                max={filtros.hasta || undefined}
                onInput={(e) =>
                  setFiltros({ ...filtros, desde: e.currentTarget.value })
                }
                onChange={(e) =>
                  setFiltros({ ...filtros, desde: e.target.value })
                }
              />
            </label>
            <label>
              Hasta
              <input
                type="date"
                value={filtros.hasta}
                min={filtros.desde || undefined}
                onInput={(e) =>
                  setFiltros({ ...filtros, hasta: e.currentTarget.value })
                }
                onChange={(e) =>
                  setFiltros({ ...filtros, hasta: e.target.value })
                }
              />
            </label>
            <p className="ayuda-fechas-publicas">
              Se incluyen ambos días, según la hora de Perú (UTC−05:00).
            </p>
          </>
        )}
        <button className="boton-principal" type="submit">
          Aplicar filtros
        </button>
        <a href="#publico" className="limpiar-publico">
          Limpiar
        </a>
      </form>
      {seccionInexistente && !mostrarFiltros && (
        <a href="#publico" className="limpiar-publico">
          Limpiar
        </a>
      )}
      {errorCatalogos && (
        <p role="status">
          No se pudieron cargar las opciones de sección y categoría. Puedes
          seguir leyendo o actualizar las noticias.
        </p>
      )}
      {cargando && (
        <p role="status" className="estado-publico">
          Cargando noticias…
        </p>
      )}
      {error && (
        <div role="alert" className="estado-publico">
          <p>{error}</p>
          <button
            className="boton-secundario"
            onClick={() => setRecarga((x) => x + 1)}
          >
            Volver a intentar
          </button>
        </div>
      )}
      {datos && !cargando && !error && (
        <>
          <p role="status" className="total-publico">
            {datos.total}{" "}
            {datos.total === 1 ? "noticia disponible" : "noticias disponibles"}{" "}
            ·{" "}
            {filtrosAplicados.q
              ? "Más relevantes primero"
              : "Más recientes primero"}
          </p>
          {datos.total === 0 ? (
            <div className="estado-publico">
              <h2>No hay noticias para mostrar</h2>
              <p>
                {seccionInexistente
                  ? "Elige otra sección o vuelve al listado completo."
                  : filtrosAplicados.q
                    ? `No encontramos coincidencias para «${filtrosAplicados.q}». Prueba otras palabras o cambia los filtros.`
                    : filtrosAplicados.seccion ||
                        filtrosAplicados.categoria ||
                        filtrosAplicados.formato
                      ? "Prueba otras opciones o limpia los filtros."
                      : "Las nuevas publicaciones aparecerán en este espacio."}
              </p>
            </div>
          ) : (
            <div className="rejilla-publica rejilla-listado">
              {datos.elementos.map((n) => (
                <TarjetaPublica
                  key={n.id_noticia}
                  noticia={n}
                  consulta={consulta}
                />
              ))}
            </div>
          )}
          {datos.total_paginas > 1 && (
            <nav
              className="paginas-publicas"
              aria-label="Paginación de noticias"
            >
              {pagina > 1 ? (
                <a
                  href={
                    "#publico?" + consultaPublica(filtrosAplicados, pagina - 1)
                  }
                >
                  ← Anterior
                </a>
              ) : (
                <span>← Anterior</span>
              )}
              <span>
                Página {datos.pagina} de {datos.total_paginas}
              </span>
              {pagina < datos.total_paginas ? (
                <a
                  href={
                    "#publico?" + consultaPublica(filtrosAplicados, pagina + 1)
                  }
                >
                  Siguiente →
                </a>
              ) : (
                <span>Siguiente →</span>
              )}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
function GaleriaPublica({
  imagenes,
  portada,
}: {
  imagenes: ImagenPublica[];
  portada: ImagenPublica | null;
}) {
  const [indice, setIndice] = useState(() =>
    Math.max(
      0,
      imagenes.findIndex((i) => i.url === portada?.url),
    ),
  );
  if (!imagenes.length) return null;
  return (
    <section
      className="galeria-publica"
      aria-label="Galería de imágenes"
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          setIndice((i) =>
            Math.max(
              0,
              Math.min(
                imagenes.length - 1,
                i + (e.key === "ArrowLeft" ? -1 : 1),
              ),
            ),
          );
        }
      }}
    >
      <Imagen imagen={imagenes[indice]} />
      <div className="controles-galeria">
        <button
          className="boton-secundario"
          disabled={indice === 0}
          onClick={() => setIndice((i) => i - 1)}
          aria-label="Imagen anterior"
        >
          ←
        </button>
        <span aria-live="polite">
          Imagen {indice + 1} de {imagenes.length}
        </span>
        <button
          className="boton-secundario"
          disabled={indice === imagenes.length - 1}
          onClick={() => setIndice((i) => i + 1)}
          aria-label="Imagen siguiente"
        >
          →
        </button>
      </div>
      <div className="miniaturas-publicas">
        {imagenes.map((i, pos) => (
          <button
            key={i.url}
            onClick={() => setIndice(pos)}
            aria-label={"Ver imagen " + (pos + 1)}
            aria-pressed={pos === indice}
          >
            {urlImagen(i.url) && (
              <img src={urlImagen(i.url)} alt="" loading="lazy" />
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
export function LecturaPublica({
  slug,
  volver,
}: {
  slug: string;
  volver: string;
}) {
  const [noticia, setNoticia] = useState<DetallePublico | null>(null),
    [error, setError] = useState(""),
    [noDisponible, setNoDisponible] = useState(false),
    [cargando, setCargando] = useState(true),
    [recarga, setRecarga] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setNoticia(null);
    setCargando(true);
    setError("");
    setNoDisponible(false);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      setNoDisponible(true);
      setCargando(false);
      return;
    }
    void apiPublica<DetallePublico>("publico/noticias/" + slug, c.signal)
      .then((n) => {
        if (!c.signal.aborted) {
          setNoticia(n);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          if (e instanceof ErrorPublico && e.estado === 404)
            setNoDisponible(true);
          else setError(mensajePublico(e));
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setCargando(false);
      });
    return () => c.abort();
  }, [slug, recarga]);
  useMetadatosPublicos({
    titulo:
      noticia?.titulo ?? (noDisponible ? "Noticia no disponible" : "Noticia"),
    descripcion:
      noticia?.resumen_breve ||
      noticia?.titulo ||
      "Consulta las noticias públicas del Portal de Noticias.",
    noIndexar: !noticia || !!error || noDisponible,
    imagen: urlImagen(noticia?.portada?.url),
    publicada: noticia?.publicada_en,
  });
  const video = noticia?.video_principal
    ? urlVideo(noticia.video_principal.url_insercion)
    : undefined;
  return (
    <div className="lectura-publica">
      <a className="volver-publico" href={volver}>
        ← Volver a las noticias
      </a>
      {cargando && (
        <p className="estado-publico" role="status">
          Cargando noticia…
        </p>
      )}
      {noDisponible && (
        <section className="estado-publico">
          <h1>Esta noticia no está disponible</h1>
          <p>Puedes consultar las publicaciones disponibles en el listado.</p>
          <a href={volver}>Ver noticias</a>
        </section>
      )}
      {error && (
        <div role="alert" className="estado-publico">
          <p>{error}</p>
          <button
            className="boton-secundario"
            onClick={() => setRecarga((x) => x + 1)}
          >
            Volver a intentar
          </button>
        </div>
      )}
      {noticia && !cargando && !error && (
        <article className="articulo-publico">
          <header>
            <nav className="ruta-publica" aria-label="Ubicación">
              <a href="/">Portada</a>
              {noticia.seccion && (
                <>
                  <span aria-hidden="true"> / </span>
                  <a
                    href={
                      "#publico?pagina=1&limite=10&id_seccion=" +
                      encodeURIComponent(noticia.seccion.id_seccion)
                    }
                  >
                    {noticia.seccion.nombre_seccion}
                  </a>
                </>
              )}
              <span aria-hidden="true"> / </span>
              <span aria-current="page">Noticia</span>
            </nav>
            <p className="categoria-publica">
              {noticia.seccion?.nombre_seccion}{" "}
              {noticia.categoria && <>/ {noticia.categoria.nombre_categoria}</>}{" "}
              · {formatos[noticia.formato]}
            </p>
            {noticia.antetitulo && (
              <p className="antetitulo-noticia-publica">{noticia.antetitulo}</p>
            )}
            <h1>{noticia.titulo}</h1>
            {noticia.resumen_breve && (
              <p className="resumen-publico">{noticia.resumen_breve}</p>
            )}
            <p className="autores-publicos">
              Por{" "}
              {noticia.autores.map((a) => a.nombre_publico_autor).join(" · ")}
            </p>
            <time className="fecha-publica" dateTime={noticia.publicada_en}>
              Publicado el {mostrarFechaEditorial(noticia.publicada_en)} · hora
              de Perú
            </time>
            {noticia.fecha_hecho && (
              <p className="hecho-publico">
                Fecha del hecho:{" "}
                {noticia.fecha_hecho
                  .slice(0, 10)
                  .split("-")
                  .reverse()
                  .join("/")}
              </p>
            )}
          </header>
          {noticia.formato !== "galeria" && noticia.portada && (
            <Imagen imagen={noticia.portada} />
          )}
          {noticia.formato === "video" &&
            (video ? (
              <VideoYoutube
                className="video-publico"
                src={video}
                titulo={"Vídeo: " + noticia.titulo}
              />
            ) : (
              <p>El vídeo no está disponible en este momento.</p>
            ))}
          {noticia.formato === "galeria" && (
            <GaleriaPublica
              imagenes={noticia.imagenes
                .filter((i) => i.funcion === "galeria")
                .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))}
              portada={noticia.portada}
            />
          )}
          {noticia.cuerpo_html && (
            <div
              className="texto-publicado"
              dangerouslySetInnerHTML={{
                __html: htmlSeguro(noticia.cuerpo_html),
              }}
            />
          )}
          {noticia.imagenes
            .filter((i) => i.funcion === "contenido")
            .map((i) => (
              <Imagen key={i.url + String(i.orden)} imagen={i} />
            ))}
          {noticia.fuentes && (
            <section className="fuentes-publicas">
              <h2>Fuentes o referencias</h2>
              <p>{noticia.fuentes}</p>
            </section>
          )}
          {noticia.formato === "columna" && (
            <section className="autoria-columna-publica">
              <h2>Sobre la autoría</h2>
              {noticia.autores.map((a) => (
                <div key={a.posicion}>
                  {urlImagen(a.foto?.url) && (
                    <img
                      src={urlImagen(a.foto?.url)}
                      alt={"Retrato de " + a.nombre_publico_autor}
                      loading="lazy"
                    />
                  )}
                  <div>
                    <h3>{a.nombre_publico_autor}</h3>
                    {a.biografia && <p>{a.biografia}</p>}
                  </div>
                </div>
              ))}
            </section>
          )}
          {!!noticia.etiquetas.length && (
            <ul
              className="etiquetas-publicas"
              aria-label="Etiquetas de la noticia"
            >
              {noticia.etiquetas.map((e) => (
                <li key={e.id_etiqueta}>{e.nombre_etiqueta}</li>
              ))}
            </ul>
          )}
        </article>
      )}
    </div>
  );
}
