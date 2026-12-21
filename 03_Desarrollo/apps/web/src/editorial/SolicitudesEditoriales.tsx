import { useEffect, useState, type FormEvent } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import type { ContextoEditorial } from "./modelos";
import { fechaUTC, mostrarFechaEditorial } from "./propuesta";

const nombres = {
  modificacion: "Abrir una corrección",
  suspension: "Suspender programación para corregir",
  cambio_horario: "Cambiar horario o retiro",
  cancelacion_programacion: "Cancelar programación",
  retiro: "Retirar de publicación",
  republicacion: "Republicar versión conservada",
};
type Tipo = keyof typeof nombres;
type Solicitud = {
  id_solicitud_editorial: string;
  id_noticia: string;
  tipo: Tipo;
  estado: string;
  motivo: string;
  resolucion: string | null;
  solicitada_en: string;
  publicacion_propuesta_en: string | null;
  retiro_propuesto_en: string | null;
  version: { titulo: string } | null;
  noticia: { enviada_papelera_en: string | null };
};
type Opciones = { tipos: Tipo[]; programada: boolean };
type Pagina = { elementos: Solicitud[]; total_paginas: number };
type Aviso = { id_notificacion: string; mensaje: string; creada_en: string };

export function SolicitudesEditoriales({
  id,
  supervision = false,
  actividad,
  accesoRechazado,
  resuelta,
  paginaCompleta = false,
  soloSolicitudes = false,
}: ContextoEditorial & {
  id?: string;
  supervision?: boolean;
  resuelta?: () => void;
  paginaCompleta?: boolean;
  soloSolicitudes?: boolean;
}) {
  const [abierto, setAbierto] = useState(paginaCompleta);
  const [historial, setHistorial] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [recarga, setRecarga] = useState(0);
  const [datos, setDatos] = useState<Pagina>();
  const [opciones, setOpciones] = useState<Opciones>();
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [tipo, setTipo] = useState<Tipo | "">("");
  const [motivo, setMotivo] = useState("");
  const [publicacion, setPublicacion] = useState("");
  const [retiro, setRetiro] = useState("");
  const [resolucion, setResolucion] = useState("");
  const [seleccion, setSeleccion] = useState<string>();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const ruta = id ? `noticias/${id}/solicitudes` : "solicitudes-editoriales";

  useEffect(() => {
    if (!abierto) return;
    const c = new AbortController();
    setDatos(undefined);
    void Promise.all([
      apiEditorial<Pagina>(
        `${ruta}?estado=${historial ? "resueltas" : "pendiente"}&pagina=${pagina}`,
        c.signal,
      ),
      id && !supervision
        ? apiEditorial<Opciones>(ruta + "/opciones", c.signal)
        : undefined,
      !id && !soloSolicitudes ? apiEditorial<Aviso[]>("avisos-editoriales", c.signal) : [],
    ])
      .then(([lista, acciones, nuevosAvisos]) => {
        if (c.signal.aborted) return;
        setDatos(lista);
        setOpciones(acciones);
        setAvisos(nuevosAvisos);
        actividad();
      })
      .catch((e: unknown) => {
        if (c.signal.aborted) return;
        if (esErrorAcceso(e)) accesoRechazado();
        else setError(mensajeError(e));
      });
    return () => c.abort();
  }, [
    abierto,
    ruta,
    id,
    supervision,
    soloSolicitudes,
    historial,
    pagina,
    recarga,
    actividad,
    accesoRechazado,
  ]);

  async function enviar(evento: FormEvent, estado?: "aprobada" | "rechazada") {
    evento.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      const rutaEscritura = estado
        ? `solicitudes-editoriales/${seleccion}/resolver`
        : ruta;
      const cuerpo = estado
        ? { estado, resolucion }
        : {
            tipo,
            motivo,
            publicacion_propuesta_en: fechaUTC(publicacion),
            retiro_propuesto_en: fechaUTC(retiro),
          };
      await apiEditorial(
        rutaEscritura,
        new AbortController().signal,
        "POST",
        cuerpo,
      );
      setTipo("");
      setMotivo("");
      setPublicacion("");
      setRetiro("");
      setSeleccion(undefined);
      setResolucion("");
      setMensaje(
        estado
          ? `Solicitud ${estado}.`
          : "Solicitud enviada al equipo de supervisión.",
      );
      setHistorial(!!estado);
      setPagina(1);
      setRecarga((n) => n + 1);
      actividad();
      if (estado) resuelta?.();
    } catch (e) {
      if (esErrorAcceso(e)) accesoRechazado();
      else setError(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }

  const vigencia = tipo === "cambio_horario" || tipo === "republicacion";
  return (
    <details
      className={id ? "bloque-editorial solicitudes-editoriales" : "solicitudes-editoriales solicitudes-compactas"}
      open={paginaCompleta ? abierto : undefined}
      onToggle={(e) => setAbierto(e.currentTarget.open)}
    >
      <summary>
        {id
          ? "Solicitudes de esta noticia"
          : soloSolicitudes ? "Solicitudes editoriales" : "Solicitudes y avisos editoriales"}
      </summary>
      {abierto && (
        <>
          {avisos.length > 0 && (
            <section aria-label="Avisos recientes">
              <h3>Avisos recientes</h3>
              <ul>
                {avisos.map((a) => (
                  <li key={a.id_notificacion}>
                    {mostrarFechaEditorial(a.creada_en)} · {a.mensaje}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="acciones-editoriales">
            <button
              type="button"
              className="boton-secundario"
              aria-pressed={!historial}
              disabled={ocupado}
              onClick={() => {
                setHistorial(false);
                setPagina(1);
              }}
            >
              Pendientes
            </button>
            <button
              type="button"
              className="boton-secundario"
              aria-pressed={historial}
              disabled={ocupado}
              onClick={() => {
                setHistorial(true);
                setPagina(1);
              }}
            >
              Resueltas
            </button>
          </div>
          {mensaje && <p role="status">{mensaje}</p>}
          {error && <p role="alert">{error}</p>}
          {!datos && !error && <p role="status">Cargando solicitudes…</p>}
          {datos?.elementos.length === 0 && (
            <p>No hay solicitudes {historial ? "resueltas" : "pendientes"}.</p>
          )}
          <ul>
            {datos?.elementos.map((s) => (
              <li key={s.id_solicitud_editorial}>
                <strong>{nombres[s.tipo] ?? s.tipo}</strong> · {s.estado} ·{" "}
                {mostrarFechaEditorial(s.solicitada_en)}
                {!id && (
                  <p>
                    {s.noticia.enviada_papelera_en ? (
                      (s.version?.titulo ?? "Tema en Papelera")
                    ) : (
                      <a
                        href={
                          (supervision ? "#revision/" : "#noticia/") +
                          s.id_noticia
                        }
                      >
                        {s.version?.titulo ?? "Abrir noticia"}
                      </a>
                    )}
                  </p>
                )}
                <p>{s.motivo}</p>
                {s.publicacion_propuesta_en && (
                  <p>
                    Publicación propuesta ·{" "}
                    {mostrarFechaEditorial(s.publicacion_propuesta_en)}
                  </p>
                )}
                {(s.tipo === "republicacion" ||
                  s.tipo === "cambio_horario") && (
                  <p>
                    Retiro propuesto ·{" "}
                    {s.retiro_propuesto_en
                      ? mostrarFechaEditorial(s.retiro_propuesto_en)
                      : "Sin retiro automático"}
                  </p>
                )}
                {s.resolucion && <p>{s.resolucion}</p>}
                {supervision &&
                  id &&
                  s.estado === "pendiente" &&
                  (seleccion === s.id_solicitud_editorial ? (
                    <form
                      onSubmit={(e) => {
                        const submit = (e.nativeEvent as SubmitEvent).submitter;
                        void enviar(
                          e,
                          submit?.getAttribute("value") === "aprobada"
                            ? "aprobada"
                            : "rechazada",
                        );
                      }}
                    >
                      <label className="campo-editorial">
                        Motivo de la decisión
                        <textarea
                          required
                          maxLength={5000}
                          value={resolucion}
                          disabled={ocupado}
                          onChange={(e) => setResolucion(e.target.value)}
                        />
                      </label>
                      <div className="acciones-editoriales">
                        <button
                          type="button"
                          className="boton-secundario"
                          disabled={ocupado}
                          onClick={() => {
                            setSeleccion(undefined);
                            setResolucion("");
                          }}
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          className="boton-secundario boton-peligro"
                          value="rechazada"
                          disabled={ocupado || !resolucion.trim()}
                        >
                          Rechazar solicitud
                        </button>
                        <button
                          type="submit"
                          className="boton-principal"
                          value="aprobada"
                          disabled={ocupado || !resolucion.trim()}
                        >
                          Aprobar y aplicar
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="boton-secundario"
                      disabled={ocupado}
                      onClick={() => {
                        setSeleccion(s.id_solicitud_editorial);
                        setResolucion("");
                      }}
                    >
                      Resolver solicitud
                    </button>
                  ))}
              </li>
            ))}
          </ul>
          {(datos?.total_paginas ?? 0) > 1 && (
            <nav aria-label="Paginación de solicitudes">
              <button
                type="button"
                className="boton-secundario"
                disabled={pagina <= 1}
                onClick={() => setPagina((p) => p - 1)}
              >
                Anterior
              </button>
              <span>
                {" "}
                Página {pagina} de {datos?.total_paginas}{" "}
              </span>
              <button
                type="button"
                className="boton-secundario"
                disabled={pagina >= (datos?.total_paginas ?? 0)}
                onClick={() => setPagina((p) => p + 1)}
              >
                Siguiente
              </button>
            </nav>
          )}
          {!historial &&
            datos?.elementos.length === 0 &&
            opciones &&
            opciones.tipos.length > 0 && (
              <form onSubmit={(e) => void enviar(e)}>
                <label className="campo-editorial">
                  Tipo de solicitud
                  <select
                    value={tipo}
                    required
                    disabled={ocupado}
                    onChange={(e) => {
                      setTipo(e.target.value as Tipo | "");
                      setPublicacion("");
                      setRetiro("");
                    }}
                  >
                    <option value="">Selecciona una opción</option>
                    {opciones.tipos.map((t) => (
                      <option key={t} value={t}>
                        {nombres[t]}
                      </option>
                    ))}
                  </select>
                </label>
                {vigencia && (
                  <fieldset>
                    <legend>Vigencia propuesta · hora de Perú</legend>
                    {(tipo === "republicacion" || opciones.programada) && (
                      <label className="campo-editorial">
                        Publicación
                        <input
                          type="datetime-local"
                          value={publicacion}
                          required={tipo === "cambio_horario"}
                          disabled={ocupado}
                          onChange={(e) => setPublicacion(e.target.value)}
                        />
                      </label>
                    )}
                    {tipo === "republicacion" && (
                      <p>
                        Deja la publicación vacía para republicar al aprobar.
                      </p>
                    )}
                    <label className="campo-editorial">
                      Retiro automático (opcional)
                      <input
                        type="datetime-local"
                        value={retiro}
                        disabled={ocupado}
                        onChange={(e) => setRetiro(e.target.value)}
                      />
                    </label>
                  </fieldset>
                )}
                <label className="campo-editorial">
                  Motivo de la solicitud
                  <textarea
                    required
                    maxLength={5000}
                    value={motivo}
                    disabled={ocupado}
                    onChange={(e) => setMotivo(e.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="boton-principal"
                  disabled={ocupado || !tipo || !motivo.trim()}
                >
                  Enviar solicitud
                </button>
              </form>
            )}
        </>
      )}
    </details>
  );
}
