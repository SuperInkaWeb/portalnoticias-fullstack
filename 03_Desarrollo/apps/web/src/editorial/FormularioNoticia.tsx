import { SolicitudesEditoriales } from "./SolicitudesEditoriales";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import { formatos, esEditable } from "./modelos";
import type {
  ContextoEditorial,
  Firma,
  Formato,
  Noticia,
  Version,
} from "./modelos";
import { Ayuda } from "./Ayuda";
import { EditorTexto } from "./EditorTexto";
import type { ControlEditor } from "./EditorTexto";
import { htmlSeguro } from "./seguridad-html";
import { CrearFirma } from "./Firmas";
import { ImagenesNoticia } from "./ImagenesNoticia";
import { DialogoVistaPrevia } from "./VistaPrevia";
import { PropuestaEditorial } from "./PropuestaEditorial";
import { ConfirmarEnvio } from "./ConfirmarEnvio";
import { HistorialNoticia } from "./HistorialNoticia";
import { EstadoPublicacion } from "./EstadoPublicacion";
import {
  fechaLima,
  fechaUTC,
  mostrarFechaEditorial,
  estadosTrabajo,
} from "./propuesta";
import type { CamposPropuesta } from "./propuesta";
import "./editorial.css";

type Seccion = { id_seccion: string; nombre_seccion: string };
type Categoria = {
  id_categoria: string;
  id_seccion: string;
  nombre_categoria: string;
};
type Etiqueta = { id_etiqueta: string; nombre_etiqueta: string };
export type CamposNoticia = CamposPropuesta & {
  titulo: string;
  antetitulo: string;
  resumen_breve: string;
  cuerpo_html: string;
  fuentes: string;
  formato: Formato | "";
  fecha_hecho: string;
  id_seccion: string;
  id_categoria: string;
  id_firmas_autoras: string[];
  id_etiquetas: string[];
  video_youtube_url: string;
};
function campos(v: Version): CamposNoticia {
  return {
    modalidad_propuesta: v.modalidad_propuesta ?? "",
    publicacion_propuesta_en: fechaLima(v.publicacion_propuesta_en),
    retiro_propuesto_en: fechaLima(v.retiro_propuesto_en),
    destacado_propuesto: v.destacado_propuesto ?? false,
    mostrar_portada_en_tarjeta: v.mostrar_portada_en_tarjeta ?? true,
    titulo: v.titulo,
    antetitulo: v.antetitulo ?? "",
    resumen_breve: v.resumen_breve ?? "",
    cuerpo_html: v.cuerpo_html ?? "",
    fuentes: v.fuentes ?? "",
    formato: v.formato ?? "",
    fecha_hecho: v.fecha_hecho?.slice(0, 10) ?? "",
    id_seccion: v.id_seccion ?? "",
    id_categoria: v.id_categoria ?? "",
    id_firmas_autoras: v.autores.map((a) => a.id_firma_editorial),
    id_etiquetas: v.etiquetas.map((e) => e.id_etiqueta),
    video_youtube_url:
      v.usos_multimedia.find((u) => u.funcion === "video_principal")?.recurso
        .ubicacion ?? "",
  };
}
export function cambiosNoticia(actual: CamposNoticia, original: CamposNoticia) {
  return Object.fromEntries(
    Object.entries(actual)
      .filter(
        ([clave, valor]) =>
          JSON.stringify(valor) !==
          JSON.stringify(original[clave as keyof CamposNoticia]),
      )
      .map(([clave, valor]) => [
        clave,
        clave === "publicacion_propuesta_en" || clave === "retiro_propuesto_en"
          ? fechaUTC(valor as string)
          : valor === "" && clave !== "titulo"
            ? null
            : valor,
      ]),
  );
}
type Comprobacion = {
  contenido_valido: boolean;
  errores: { campo: string; codigo: string; mensaje: string }[];
};
export function FormularioNoticia({
  id,
  actividad,
  accesoRechazado,
  cambios,
}: ContextoEditorial & { id: string; cambios: (valor: boolean) => void }) {
  const [noticia, setNoticia] = useState<Noticia | null>(null);
  const [datos, setDatos] = useState<CamposNoticia | null>(null);
  const [secciones, setSecciones] = useState<Seccion[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [etiquetas, setEtiquetas] = useState<Etiqueta[]>([]);
  const [firmas, setFirmas] = useState<Firma[]>([]);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [revision, setRevision] = useState(0);
  const [nuevaFirma, setNuevaFirma] = useState(false);
  const [firmaPendiente, setFirmaPendiente] = useState(false);
  const [comprobacion, setComprobacion] = useState<Comprobacion | null>(null);
  const control = useRef(new AbortController());
  const original = useRef<CamposNoticia | null>(null);
  const editorTexto = useRef<ControlEditor>(null);
  const [imagenesPendientes, setImagenesPendientes] = useState(false);
  const [imagenesOcupadas, setImagenesOcupadas] = useState(false);
  const [vistaPrevia, setVistaPrevia] = useState(false);
  const [confirmandoEnvio, setConfirmandoEnvio] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [revisionHistorial, setRevisionHistorial] = useState(0);
  const focoTrasGuardar = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!ocupado && !imagenesOcupadas && focoTrasGuardar.current) {
      focoTrasGuardar.current.focus({ preventScroll: true });
      focoTrasGuardar.current = null;
    }
  }, [ocupado, imagenesOcupadas]);
  const pendiente =
    !!datos &&
    !!original.current &&
    JSON.stringify(datos) !== JSON.stringify(original.current);
  const palabrasResumen = datos?.resumen_breve.match(/\S+/gu)?.length ?? 0;
  useEffect(() => {
    cambios(pendiente || imagenesPendientes || firmaPendiente);
    return () => cambios(false);
  }, [pendiente, imagenesPendientes, firmaPendiente, cambios]);
  useEffect(() => {
    const c = new AbortController();
    control.current = c;
    setCargando(true);
    setError("");
    void Promise.all([
      apiEditorial<Noticia>("noticias/" + id, c.signal),
      apiEditorial<Seccion[]>("catalogos/secciones", c.signal),
      apiEditorial<Categoria[]>("catalogos/categorias", c.signal),
      apiEditorial<Etiqueta[]>("catalogos/etiquetas", c.signal),
      apiEditorial<Firma[]>("noticias/firmas", c.signal),
    ])
      .then(([n, s, cat, et, f]) => {
        if (c.signal.aborted) return;
        if (!n.versiones[0]) throw new Error("Sin versión");
        setNoticia(n);
        const valores = campos(n.versiones[0]);
        original.current = valores;
        setDatos(valores);
        setSecciones(s);
        setCategorias(cat);
        setEtiquetas(et);
        setFirmas(f);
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
  }, [id, revision, actividad, accesoRechazado]);
  function modificar<K extends keyof CamposNoticia>(
    clave: K,
    valor: CamposNoticia[K],
  ) {
    setDatos((actual) => actual && { ...actual, [clave]: valor });
    setMensaje("");
    setComprobacion(null);
  }
  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (
      !datos ||
      !original.current ||
      !noticia ||
      !esEditable(noticia) ||
      ocupado ||
      imagenesOcupadas ||
      enviando
    )
      return;
    if (palabrasResumen > 300) {
      setError(
        "El resumen breve admite hasta 300 palabras. Corrígelo antes de guardar.",
      );
      return;
    }
    setError("");
    setMensaje("");
    let cuerpo: Record<string, unknown>;
    try {
      cuerpo = cambiosNoticia(
        {
          ...datos,
          cuerpo_html: htmlSeguro(
            editorTexto.current?.leer() ?? datos.cuerpo_html,
          ),
        },
        original.current,
      );
    } catch (fallo) {
      setError(
        fallo instanceof Error
          ? fallo.message
          : "Revisa los datos de la propuesta.",
      );
      return;
    }
    if (!Object.keys(cuerpo).length) {
      setMensaje("No hay cambios pendientes de guardar.");
      return;
    }
    focoTrasGuardar.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setOcupado(true);
    try {
      const n = await apiEditorial<Noticia>(
        "noticias/" + id + "/borrador",
        control.current.signal,
        "PATCH",
        cuerpo,
      );
      if (control.current.signal.aborted) return;
      const valores = campos(n.versiones[0]);
      original.current = valores;
      setNoticia(n);
      setDatos(valores);
      cambios(imagenesPendientes);
      actividad();
      setMensaje("Borrador guardado. El contenido sigue siendo privado.");
      setComprobacion(null);
      setRevisionHistorial((r) => r + 1);
    } catch (fallo) {
      if (!control.current.signal.aborted) {
        if (esErrorAcceso(fallo)) accesoRechazado();
        else setError(mensajeError(fallo));
      }
    } finally {
      if (!control.current.signal.aborted) setOcupado(false);
    }
  }
  async function comprobar() {
    setOcupado(true);
    setError("");
    try {
      const resultado = await apiEditorial<Comprobacion>(
        "noticias/" + id + "/validacion-contenido",
        control.current.signal,
      );
      if (!control.current.signal.aborted) {
        setComprobacion(resultado);
        actividad();
      }
    } catch (fallo) {
      if (!control.current.signal.aborted) {
        if (esErrorAcceso(fallo)) accesoRechazado();
        else setError(mensajeError(fallo));
      }
    } finally {
      if (!control.current.signal.aborted) setOcupado(false);
    }
  }
  if (cargando)
    return (
      <p role="status" className="cargando">
        Cargando la noticia…
      </p>
    );
  if (!datos || !noticia)
    return (
      <section className="editorial">
        <h1>No se pudo abrir la noticia</h1>
        <p role="alert">{error}</p>
        <button
          className="boton-secundario"
          onClick={() => setRevision((r) => r + 1)}
        >
          Volver a intentar
        </button>
        <p>
          <a href="#mis-temas">Volver a Mis temas</a>
        </p>
      </section>
    );
  const version = noticia.versiones[0];
  const devolucion = version.revisiones?.find((r) => r.decision === "devuelta");
  const editable = esEditable(noticia);
  const formatoBloqueado =
    version.estado_trabajo !== "borrador" || !!noticia.id_version_publica;
  const cambiarFirma = (idFirma: string) =>
    modificar(
      "id_firmas_autoras",
      datos.id_firmas_autoras.includes(idFirma)
        ? datos.id_firmas_autoras.filter((i) => i !== idFirma)
        : [...datos.id_firmas_autoras, idFirma],
    );
  const firmasDisponibles = [
    ...firmas,
    ...version.autores
      .filter(
        (a) =>
          !firmas.some((f) => f.id_firma_editorial === a.id_firma_editorial),
      )
      .map((a) => ({
        id_firma_editorial: a.id_firma_editorial,
        nombre_publico_firma: a.nombre_publico_autor + " (firma conservada)",
        biografia: a.biografia,
      })),
  ];
  const etiquetasDisponibles = [
    ...etiquetas,
    ...version.etiquetas
      .filter((e) => !etiquetas.some((t) => t.id_etiqueta === e.id_etiqueta))
      .map((e) => ({
        id_etiqueta: e.id_etiqueta,
        nombre_etiqueta: e.etiqueta.nombre_etiqueta + " (inactiva)",
      })),
  ];
  return (
    <section className="editorial" aria-labelledby="titulo-editar">
      <div className="titulo-editorial">
        <div>
          <span className="etiqueta">
            Espacio del Editor · Versión {version.numero}
          </span>
          <h1 id="titulo-editar">
            {editable ? "Editar borrador" : "Consultar noticia"}
          </h1>
          <p>
            {version.estado_trabajo === "devuelta"
              ? "Devuelta para corregir"
              : editable
                ? "Borrador en preparación"
                : (estadosTrabajo[version.estado_trabajo] ??
                  "Versión protegida")}
          </p>
        </div>
        <div className="acciones-editoriales">
          <button
            type="button"
            className="boton-secundario"
            disabled={
              pendiente ||
              imagenesPendientes ||
              ocupado ||
              imagenesOcupadas ||
              enviando ||
              confirmandoEnvio ||
              nuevaFirma ||
              vistaPrevia
            }
            onClick={() => {
              setRevision((r) => r + 1);
              setRevisionHistorial((r) => r + 1);
            }}
          >
            Actualizar estado
          </button>
          <a href="#mis-temas">Mis temas</a>
        </div>
      </div>
      <aside className="barra-edicion" aria-label="Acciones y guardado">
        <h2>Barra de edición</h2>
        {error && (
          <p className="mensaje mensaje-denegada" role="alert">
            {error}
          </p>
        )}
        {mensaje && (
          <p className="mensaje" role="status">
            {mensaje}
          </p>
        )}
        <div className="acciones-editoriales acciones-guardado">
          <button
            type="submit"
            form="formulario-noticia"
            className="boton-principal boton-editorial"
            disabled={!editable || ocupado || imagenesOcupadas || enviando}
          >
            {ocupado ? "Procesando…" : "Guardar borrador"}
          </button>
          <span>
            {pendiente ? "Hay cambios sin guardar." : "Sin cambios pendientes."}
          </span>
        </div>
        <div className="acciones-editoriales">
          {editable && (
            <button
              type="submit"
              form={"imagenes-" + version.id_version_noticia}
              onClick={(e) => {
                focoTrasGuardar.current = e.currentTarget;
              }}
              className="boton-secundario"
              disabled={
                !imagenesPendientes || ocupado || imagenesOcupadas || enviando
              }
            >
              Guardar imágenes
            </button>
          )}
          <span>
            {imagenesPendientes
              ? "Imágenes con cambios sin guardar."
              : "Sin cambios en las imágenes."}
          </span>
          <button
            type="button"
            className="boton-secundario"
            disabled={ocupado || imagenesOcupadas || enviando}
            onClick={() => setVistaPrevia(true)}
          >
            Vista previa guardada
          </button>
        </div>
        <nav className="pasos-editoriales" aria-label="Secciones de la noticia">
          {[
            ["datos-noticia", "Datos"],
            ["firmas-noticia", "Firmas"],
            ["contenido-noticia", "Contenido"],
            ["imagenes-noticia", "Imágenes"],
            ["publicacion-noticia", "Publicación"],
            ["envio-noticia", "Revisión y envío"],
          ]
            .filter(([destino]) => editable || destino !== "envio-noticia")
            .map(([destino, texto]) => (
              <button
                type="button"
                key={destino}
                onClick={() => {
                  const bloque = document.getElementById(destino);
                  const barra = document.querySelector(".barra-edicion");
                  if (bloque && barra)
                    bloque.style.scrollMarginTop = `${Math.ceil(barra.getBoundingClientRect().height) + 16}px`;
                  bloque?.focus({ preventScroll: true });
                  bloque?.scrollIntoView?.({ block: "start" });
                }}
              >
                {texto}
              </button>
            ))}
        </nav>
      </aside>
      <EstadoPublicacion noticia={noticia} />
      {noticia.estado_publicacion !== "sin_publicar" && (
        <SolicitudesEditoriales
          id={id}
          actividad={actividad}
          accesoRechazado={accesoRechazado}
        />
      )}
      <p>
        Actualiza el estado para consultar cambios de publicación o retiro.
        Guarda primero los cambios de texto e imágenes si estás editando.
      </p>
      {!editable && (
        <p className="aviso-editorial" role="status">
          {version.estado_trabajo === "pendiente_aprobacion"
            ? "Pendiente de aprobación. El Supervisor revisará esta versión; sus datos e imágenes están bloqueados para edición."
            : "Esta versión no se puede modificar. La noticia conserva su estado actual."}
          {version.enviada_en && (
            <>
              {" "}
              Enviada el {mostrarFechaEditorial(version.enviada_en)} (hora de
              Perú).
            </>
          )}
        </p>
      )}
      {version.estado_trabajo === "devuelta" && (
        <section
          className="bloque-editorial observaciones-editor"
          aria-label="Observaciones del Supervisor"
        >
          <h2>Observaciones del Supervisor</h2>
          {devolucion ? (
            <>
              <p className="observacion-texto">{devolucion.observaciones}</p>
              <p>
                {devolucion.supervisor.nombre_usuario} ·{" "}
                {mostrarFechaEditorial(devolucion.decidida_en)} · hora de Perú
              </p>
            </>
          ) : (
            <p>
              Consulta el historial para revisar el motivo de la devolución.
            </p>
          )}
          <p>
            Corrige los datos e imágenes necesarios, guarda los cambios y pulsa{" "}
            <strong>Reenviar a revisión</strong>.{" "}
            {noticia.id_version_publica
              ? "La versión pública anterior se conserva mientras se revisa esta corrección."
              : "El reenvío no publica la noticia."}
          </p>
        </section>
      )}

      <form id="formulario-noticia" onSubmit={(e) => void guardar(e)}>
        <fieldset
          disabled={!editable || ocupado || enviando}
          className="sin-borde"
        >
          <section
            id="datos-noticia"
            tabIndex={-1}
            className="bloque-editorial"
          >
            <header className="cabecera-bloque">
              <h2>Datos de la noticia</h2>
              <Ayuda nombre="Cómo completar los datos de la noticia">
                <p>
                  El título admite hasta 140 caracteres y el resumen breve hasta
                  300 palabras. El antetítulo introduce el tema; la fecha del hecho
                  indica cuándo ocurrió, no cuándo se publicará.
                </p>
                <p>
                  Selecciona sección y categoría compatibles. Puedes guardar sin
                  completar todos los campos. El formato solo cambia en un
                  borrador inicial sin versión pública.
                </p>
              </Ayuda>
            </header>
            <div className="campos-editoriales dos-columnas">
              <label className="ancho-completo">
                Título
                <input
                  required
                  maxLength={140}
                  value={datos.titulo}
                  onChange={(e) => modificar("titulo", e.target.value)}
                />
              </label>
              <label className="ancho-completo">
                Antetítulo
                <input
                  value={datos.antetitulo}
                  onChange={(e) => modificar("antetitulo", e.target.value)}
                />
              </label>
              <label className="ancho-completo">
                Resumen breve
                <textarea
                  aria-label="Resumen breve"
                  aria-describedby="contador-resumen"
                  aria-invalid={palabrasResumen > 300}
                  value={datos.resumen_breve}
                  onChange={(e) => modificar("resumen_breve", e.target.value)}
                />
                <small id="contador-resumen" aria-live="polite">
                  {palabrasResumen}/300 palabras
                  {palabrasResumen > 300 &&
                    " — Reduce el resumen antes de guardarlo."}
                </small>
              </label>
              <label>
                Formato
                <select
                  value={datos.formato}
                  disabled={formatoBloqueado}
                  onChange={(e) =>
                    modificar("formato", e.target.value as Formato)
                  }
                >
                  <option value="">Por definir</option>
                  {Object.entries(formatos).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
                {formatoBloqueado && (
                  <small>El formato se conserva en esta versión.</small>
                )}
              </label>
              <label>
                Fecha del hecho (opcional)
                <input
                  type="date"
                  value={datos.fecha_hecho}
                  onChange={(e) => modificar("fecha_hecho", e.target.value)}
                />
              </label>
              <label>
                Sección
                <select
                  value={datos.id_seccion}
                  onChange={(e) => {
                    modificar("id_seccion", e.target.value);
                    modificar("id_categoria", "");
                  }}
                >
                  <option value="">Por definir</option>
                  {datos.id_seccion &&
                    !secciones.some(
                      (s) => s.id_seccion === datos.id_seccion,
                    ) && (
                      <option value={datos.id_seccion} disabled>
                        Sección conservada (inactiva)
                      </option>
                    )}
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
                  value={datos.id_categoria}
                  disabled={!datos.id_seccion}
                  onChange={(e) => modificar("id_categoria", e.target.value)}
                >
                  <option value="">Por definir</option>
                  {datos.id_categoria &&
                    !categorias.some(
                      (c) => c.id_categoria === datos.id_categoria,
                    ) && (
                      <option value={datos.id_categoria} disabled>
                        Categoría conservada (inactiva)
                      </option>
                    )}
                  {categorias
                    .filter((c) => c.id_seccion === datos.id_seccion)
                    .map((c) => (
                      <option key={c.id_categoria} value={c.id_categoria}>
                        {c.nombre_categoria}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          </section>
          <section
            id="firmas-noticia"
            tabIndex={-1}
            className="bloque-editorial"
          >
            <header className="cabecera-bloque">
              <h2>Firmas y etiquetas</h2>
              <Ayuda nombre="Cómo seleccionar firmas y etiquetas">
                <p>
                  Selecciona hasta tres firmas de autoría pública en el orden en
                  que aparecerán. No son firmas digitales ni cuentas del portal.
                </p>
                <p>
                  Puedes registrar una firma si no existe. Las etiquetas
                  permiten identificar los temas de la noticia.
                </p>
              </Ayuda>
            </header>
            <p>
              Selecciona de una a tres firmas para completar la autoría. Puedes
              guardar el borrador sin firmas.
            </p>
            <div
              className="selecciones-editoriales"
              role="group"
              aria-label="Firmas disponibles"
            >
              {firmasDisponibles.map((f) => (
                <label key={f.id_firma_editorial}>
                  <input
                    type="checkbox"
                    checked={datos.id_firmas_autoras.includes(
                      f.id_firma_editorial,
                    )}
                    disabled={
                      !datos.id_firmas_autoras.includes(f.id_firma_editorial) &&
                      (datos.id_firmas_autoras.length >= 3 ||
                        !firmas.some(
                          (a) => a.id_firma_editorial === f.id_firma_editorial,
                        ))
                    }
                    onChange={() => cambiarFirma(f.id_firma_editorial)}
                  />
                  {f.nombre_publico_firma}
                </label>
              ))}
            </div>
            <ol className="orden-firmas">
              {datos.id_firmas_autoras.map((idFirma, indice) => (
                <li key={idFirma}>
                  {
                    firmasDisponibles.find(
                      (f) => f.id_firma_editorial === idFirma,
                    )?.nombre_publico_firma
                  }
                  <button
                    type="button"
                    className="accion-catalogo"
                    disabled={indice === 0}
                    aria-label={"Subir firma " + (indice + 1)}
                    onClick={() => {
                      const lista = [...datos.id_firmas_autoras];
                      [lista[indice - 1], lista[indice]] = [
                        lista[indice],
                        lista[indice - 1],
                      ];
                      modificar("id_firmas_autoras", lista);
                    }}
                  >
                    ↑ Subir
                  </button>
                  <button
                    type="button"
                    className="accion-catalogo"
                    aria-label={"Quitar firma " + (indice + 1)}
                    onClick={() => cambiarFirma(idFirma)}
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="boton-secundario"
              onClick={() => setNuevaFirma(true)}
            >
              Registrar firma
            </button>
            <h3>Etiquetas</h3>
            <div
              className="selecciones-editoriales"
              role="group"
              aria-label="Etiquetas disponibles"
            >
              {etiquetasDisponibles.map((et) => (
                <label key={et.id_etiqueta}>
                  <input
                    type="checkbox"
                    checked={datos.id_etiquetas.includes(et.id_etiqueta)}
                    disabled={
                      !datos.id_etiquetas.includes(et.id_etiqueta) &&
                      (datos.id_etiquetas.length >= 50 ||
                        !etiquetas.some(
                          (t) => t.id_etiqueta === et.id_etiqueta,
                        ))
                    }
                    onChange={() =>
                      modificar(
                        "id_etiquetas",
                        datos.id_etiquetas.includes(et.id_etiqueta)
                          ? datos.id_etiquetas.filter(
                              (i) => i !== et.id_etiqueta,
                            )
                          : [...datos.id_etiquetas, et.id_etiqueta],
                      )
                    }
                  />
                  {et.nombre_etiqueta}
                </label>
              ))}
            </div>
            {!etiquetasDisponibles.length && (
              <p>No hay etiquetas disponibles.</p>
            )}
          </section>
          <section
            id="contenido-noticia"
            tabIndex={-1}
            className="bloque-editorial"
          >
            <header className="cabecera-bloque">
              <h2>
                Contenido ·{" "}
                {datos.formato ? formatos[datos.formato] : "Por definir"}
              </h2>
              <Ayuda nombre="Cómo preparar el contenido según el formato">
                <p>
                  Nota y columna requieren cuerpo con texto. Vídeo utiliza un
                  enlace principal de YouTube; la galería requiere entre dos y
                  diez imágenes ordenadas, con una portada de la selección.
                </p>
                <p>
                  El guardado conserva solo el formato de texto permitido. Las
                  fuentes son referencias editoriales opcionales. Comprobar
                  contenido revisa los datos ya guardados y no envía a
                  aprobación.
                </p>
              </Ayuda>
            </header>
            {datos.formato === "video" && (
              <label className="campo-editorial">
                Enlace principal de YouTube
                <input
                  type="url"
                  maxLength={2048}
                  value={datos.video_youtube_url}
                  onChange={(e) =>
                    modificar("video_youtube_url", e.target.value)
                  }
                  placeholder="https://www.youtube.com/watch?v=…"
                />
              </label>
            )}
            {datos.formato === "galeria" && (
              <p className="aviso-editorial">
                La galería completa requiere de dos a diez imágenes distintas y
                una portada perteneciente a la selección.
              </p>
            )}
            <EditorTexto
              control={editorTexto}
              valor={datos.cuerpo_html}
              cambiar={(html) => modificar("cuerpo_html", html)}
              bloqueado={!editable || ocupado}
            />
            <label className="campo-editorial">
              Fuentes o referencias
              <textarea
                value={datos.fuentes}
                onChange={(e) => modificar("fuentes", e.target.value)}
              />
            </label>
          </section>
        </fieldset>
      </form>
      <ImagenesNoticia
        accionesExternas
        key={version.id_version_noticia}
        idNoticia={id}
        idVersion={version.id_version_noticia}
        usos={version.usos_multimedia}
        formato={version.formato}
        bloqueado={!editable || ocupado || enviando}
        cambios={setImagenesPendientes}
        procesando={setImagenesOcupadas}
        actividad={actividad}
        accesoRechazado={accesoRechazado}
        guardado={(usos) => {
          setNoticia(
            (n) =>
              n && {
                ...n,
                versiones: [
                  {
                    ...n.versiones[0],
                    usos_multimedia: [
                      ...n.versiones[0].usos_multimedia.filter(
                        (u) => u.recurso.tipo !== "imagen",
                      ),
                      ...usos,
                    ],
                  },
                ],
              },
          );
          setComprobacion(null);
          setRevisionHistorial((r) => r + 1);
        }}
      />
      <div id="publicacion-noticia" tabIndex={-1}>
        <fieldset
          className="sin-borde"
          disabled={!editable || ocupado || enviando}
        >
          <PropuestaEditorial
            formulario="formulario-noticia"
            datos={datos}
            cambiar={(valores) => {
              setDatos((actual) => actual && { ...actual, ...valores });
              setMensaje("");
              setComprobacion(null);
            }}
          />
        </fieldset>
      </div>
      {editable && (
        <section
          id="envio-noticia"
          tabIndex={-1}
          className="bloque-editorial bloque-envio"
          aria-labelledby="titulo-envio"
        >
          <h2 id="titulo-envio">Revisión editorial</h2>
          <p>
            Envía únicamente el contenido guardado. El sistema comprobará los
            requisitos antes de bloquear la versión para revisión del
            Supervisor.
          </p>
          <button
            type="button"
            className="boton-secundario"
            disabled={
              pendiente ||
              imagenesPendientes ||
              ocupado ||
              imagenesOcupadas ||
              enviando
            }
            onClick={() => void comprobar()}
          >
            Comprobar contenido guardado
          </button>
          {(pendiente || imagenesPendientes) && (
            <p className="aviso-editorial">
              Guarda los datos y las imágenes pendientes antes de enviar.
            </p>
          )}
          <button
            type="button"
            className="boton-principal boton-editorial"
            disabled={
              pendiente ||
              imagenesPendientes ||
              ocupado ||
              imagenesOcupadas ||
              enviando
            }
            onClick={() => setConfirmandoEnvio(true)}
          >
            {version.estado_trabajo === "devuelta"
              ? "Reenviar a revisión"
              : "Enviar a revisión"}
          </button>
        </section>
      )}

      <HistorialNoticia
        id={id}
        revision={revisionHistorial}
        actividad={actividad}
        accesoRechazado={accesoRechazado}
      />
      {comprobacion && (
        <section
          className="bloque-editorial"
          aria-label="Resultado de comprobación"
        >
          <h2>
            {comprobacion.contenido_valido
              ? "El contenido cumple los mínimos"
              : "Contenido por completar"}
          </h2>
          <p>Esta comprobación no aprueba ni publica la noticia.</p>
          <ul>
            {comprobacion.errores.map((e, i) => (
              <li key={i}>{e.mensaje}</li>
            ))}
          </ul>
        </section>
      )}
      {nuevaFirma && (
        <CrearFirma
          cambios={setFirmaPendiente}
          cerrar={() => setNuevaFirma(false)}
          creada={(firma) => {
            setFirmas((f) => [...f, firma]);
            if (datos.id_firmas_autoras.length < 3)
              modificar("id_firmas_autoras", [
                ...datos.id_firmas_autoras,
                firma.id_firma_editorial,
              ]);
            setNuevaFirma(false);
          }}
          actividad={actividad}
          accesoRechazado={accesoRechazado}
        />
      )}
      {vistaPrevia && (
        <DialogoVistaPrevia
          id={id}
          cerrar={() => setVistaPrevia(false)}
          actividad={actividad}
          accesoRechazado={accesoRechazado}
        />
      )}
      {confirmandoEnvio && editable && (
        <ConfirmarEnvio
          noticia={noticia}
          cerrar={() => setConfirmandoEnvio(false)}
          procesando={setEnviando}
          actividad={actividad}
          accesoRechazado={accesoRechazado}
          recargar={() => {
            setConfirmandoEnvio(false);
            setRevision((r) => r + 1);
          }}
          enviado={(n) => {
            const valores = campos(n.versiones[0]);
            original.current = valores;
            setNoticia(n);
            setDatos(valores);
            cambios(false);
            setConfirmandoEnvio(false);
            setComprobacion(null);
            setMensaje(
              "La noticia está Pendiente de aprobación. Puedes consultar el contenido, la vista previa y el historial.",
            );
            setRevisionHistorial((r) => r + 1);
          }}
        />
      )}
    </section>
  );
}
