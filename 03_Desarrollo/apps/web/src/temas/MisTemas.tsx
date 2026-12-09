import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { consultarTemas, ErrorTemas } from "./api-temas";
import type { ConsultaTemas, EstadoTrabajo, PaginaTemas } from "./api-temas";
import "./mis-temas.css";
import { estadosTrabajo } from "../editorial/propuesta";
import {
  apiEditorial,
  esErrorAcceso,
  mensajeError,
} from "../editorial/api-editorial";
import type { Tema } from "./api-temas";
import { IconoAccion } from "./IconoAccion";
import { Ayuda } from "../editorial/Ayuda";

const inicial: ConsultaTemas = { buscar: "", estado: "", pagina: 1, limite: 5 };
const formatos = {
  nota: "Nota",
  video: "Vídeo",
  galeria: "Galería",
  columna: "Columna",
};
const publicaciones: Record<string, string> = {
  sin_publicar: "Sin publicar",
  publicada: "Publicada",
  programada: "Programada",
  despublicada: "Despublicada",
};
const fecha = new Intl.DateTimeFormat("es-EC", {
  dateStyle: "medium",
  timeStyle: "short",
});
function mostrarFecha(valor: string) {
  const instante = new Date(valor);
  return Number.isNaN(instante.getTime())
    ? "Sin fecha disponible"
    : fecha.format(instante);
}

export function MisTemas({
  actividad,
  accesoRechazado,
  papelera = false,
}: {
  papelera?: boolean;
  actividad: () => void;
  accesoRechazado: () => void;
}) {
  const [consulta, setConsulta] = useState<ConsultaTemas>(inicial);
  const [buscar, setBuscar] = useState("");
  const [estado, setEstado] = useState<EstadoTrabajo>("");
  const [pagina, setPagina] = useState<PaginaTemas | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [accionPapelera, setAccionPapelera] = useState<
    "retirar" | "restaurar" | "eliminar"
  >("retirar");
  const [confirmacionTitulo, setConfirmacionTitulo] = useState("");
  const [avisoOperacion, setAvisoOperacion] = useState("");
  const [porRetirar, setPorRetirar] = useState<Tema | null>(null);
  const [retirando, setRetirando] = useState(false);
  const [errorRetiro, setErrorRetiro] = useState("");
  const dialogoRetiro = useRef<HTMLDialogElement>(null);
  const retiroPeticion = useRef<AbortController | null>(null);
  const botonRetiro = useRef<HTMLButtonElement | null>(null);
  const ocupadoRetiro = useRef(false);
  useEffect(() => () => retiroPeticion.current?.abort(), []);
  useEffect(() => {
    if (porRetirar) dialogoRetiro.current?.showModal();
  }, [porRetirar]);
  function cerrarRetiro() {
    dialogoRetiro.current?.close();
    setPorRetirar(null);
    botonRetiro.current?.focus();
  }
  async function enviarPapelera() {
    if (
      !porRetirar ||
      ocupadoRetiro.current ||
      confirmacionTitulo !== porRetirar.versiones[0]?.titulo
    )
      return;
    ocupadoRetiro.current = true;
    const c = new AbortController();
    retiroPeticion.current = c;
    setRetirando(true);
    setErrorRetiro("");
    try {
      await apiEditorial(
        accionPapelera === "eliminar"
          ? "noticias/papelera/" + porRetirar.id_noticia
          : "noticias/" +
              porRetirar.id_noticia +
              (accionPapelera === "restaurar" ? "/restaurar" : "/papelera"),
        c.signal,
        accionPapelera === "eliminar" ? "DELETE" : "POST",
        {
          id_version_noticia: porRetirar.versiones[0].id_version_noticia,
          titulo_confirmacion: confirmacionTitulo,
        },
      );
      if (c.signal.aborted) return;
      cerrarRetiro();
      setAvisoOperacion(
        accionPapelera === "restaurar"
          ? "Tema restaurado. Ya puedes retomarlo desde Mis temas; no se ha publicado."
          : accionPapelera === "eliminar"
            ? "Borrador eliminado definitivamente. Sus imágenes reutilizables permanecen en la biblioteca."
            : "Tema enviado a Papelera. Puedes restaurarlo desde ese espacio.",
      );
      enfocarResultados.current = true;
      setRevision((v) => v + 1);
      actividad();
    } catch (e) {
      if (!c.signal.aborted) {
        if (esErrorAcceso(e)) accesoRechazado();
        else setErrorRetiro(mensajeError(e));
      }
    } finally {
      ocupadoRetiro.current = false;
      if (!c.signal.aborted) setRetirando(false);
    }
  }
  const peticion = useRef<AbortController | null>(null);
  const resumen = useRef<HTMLParagraphElement>(null);
  const enfocarResultados = useRef(false);

  useLayoutEffect(() => {
    if (pagina && enfocarResultados.current) {
      resumen.current?.focus();
      enfocarResultados.current = false;
    }
  }, [pagina]);

  useEffect(() => {
    const controlador = new AbortController();
    peticion.current = controlador;
    setCargando(true);
    setError(false);
    setPagina(null);
    void consultarTemas(consulta, controlador.signal, papelera)
      .then((resultado) => {
        if (controlador.signal.aborted) return;
        // Otro proceso puede retirar un tema mientras el Editor consulta una página.
        const ultima = Math.max(1, resultado.total_paginas);
        if (consulta.pagina > ultima) {
          setConsulta((actual) => ({ ...actual, pagina: ultima }));
          return;
        }
        setPagina(resultado);
        actividad();
      })
      .catch((fallo: unknown) => {
        if (controlador.signal.aborted) return;
        if (fallo instanceof ErrorTemas && [401, 403].includes(fallo.codigo))
          accesoRechazado();
        else setError(true);
      })
      .finally(() => {
        if (peticion.current === controlador && !controlador.signal.aborted)
          setCargando(false);
      });
    return () => controlador.abort();
  }, [consulta, revision, actividad, accesoRechazado, papelera]);

  function aplicar(evento: FormEvent) {
    evento.preventDefault();
    setBuscar(buscar.trim());
    setConsulta((actual) => ({
      ...actual,
      buscar: buscar.trim(),
      estado,
      pagina: 1,
    }));
  }
  function limpiar() {
    setBuscar("");
    setEstado("");
    setConsulta((actual) => ({ ...actual, buscar: "", estado: "", pagina: 1 }));
  }
  function cambiarPagina(numero: number) {
    enfocarResultados.current = true;
    setConsulta((actual) => ({ ...actual, pagina: numero }));
  }

  return (
    <section className="mis-temas" aria-labelledby="titulo-temas">
      <div className="titulo-temas">
        <div>
          <span className="etiqueta">Espacio del Editor</span>
          <h1 id="titulo-temas">{papelera ? "Papelera" : "Mis temas"}</h1>
          <p>
            {papelera
              ? "Consulta o restaura los temas que retiraste de Mis temas. Solo puedes eliminar definitivamente los borradores nunca enviados a revisión; los temas con historial editorial se conservan."
              : "Consulta tus temas y sigue su estado de revisión."}
          </p>
        </div>
        <div className="acciones-cabecera-temas">
          <button
            className="boton-secundario"
            disabled={cargando}
            onClick={() => setRevision((valor) => valor + 1)}
          >
            Actualizar
          </button>
          {!papelera && (
            <a className="boton-principal" href="#nueva-noticia">
              Nueva noticia
            </a>
          )}
        </div>
      </div>
      {avisoOperacion && (
        <p className="aviso-operacion-papelera" role="status">
          {avisoOperacion}
        </p>
      )}
      {!papelera && pagina?.resumen && (
        <section
          className="resumen-jornada"
          aria-label="Resumen de todos mis temas"
        >
          <p>
            Tus temas activos · {pagina.resumen.total} en total, sin incluir
            Papelera. Los filtros solo cambian el listado.
          </p>
          <div className="tarjetas-resumen">
            {(
              [
                ["borrador", "Borradores", "borradores"],
                ["pendiente_aprobacion", "En revisión", "en_revision"],
                ["devuelta", "Por corregir", "por_corregir"],
              ] as const
            ).map(([valor, nombre, campo]) => (
              <button
                key={valor}
                type="button"
                aria-label={"Filtrar: " + nombre}
                onClick={() => {
                  setEstado(valor);
                  setConsulta((actual) => ({
                    ...actual,
                    estado: valor,
                    pagina: 1,
                  }));
                }}
              >
                <span>{nombre}</span>
                <strong>{pagina.resumen![campo]}</strong>
                <small>Filtrar todos tus temas →</small>
              </button>
            ))}
            <div>
              <span>Publicadas</span>
              <strong>{pagina.resumen.publicadas}</strong>
              <small>Pueden tener una corrección en curso.</small>
            </div>
          </div>
        </section>
      )}
      <form
        className="filtros-temas"
        aria-label={papelera ? "Filtrar Papelera" : "Filtrar mis temas"}
        onSubmit={aplicar}
      >
        <div className="campo-temas">
          <label htmlFor="buscar-temas">Buscar por título</label>
          <input
            id="buscar-temas"
            type="search"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
            placeholder="Escribe parte del título"
            autoComplete="off"
          />
        </div>
        <div className="campo-temas">
          <label htmlFor="estado-temas">Estado de trabajo</label>
          <select
            id="estado-temas"
            value={estado}
            onChange={(e) => setEstado(e.target.value as EstadoTrabajo)}
          >
            <option value="">Todos los estados</option>
            <option value="borrador">Borrador</option>
            <option value="devuelta">Devuelta</option>
            <option value="pendiente_aprobacion">
              Pendiente de aprobación
            </option>
            <option value="cerrada">Cerrada</option>
          </select>
        </div>
        <button className="boton-principal aplicar-temas" type="submit">
          Aplicar filtros
        </button>
        <button className="boton-secundario" type="button" onClick={limpiar}>
          Limpiar
        </button>
      </form>
      <div className="opciones-temas">
        <p>
          {papelera
            ? "Temas retirados, con sus estados y versiones conservados."
            : "Ordenados por última actualización. Los temas de Papelera no aparecen aquí."}
        </p>
        <div className="tamano-pagina">
          <label htmlFor="limite-temas">Temas por página</label>
          <select
            id="limite-temas"
            value={consulta.limite}
            onChange={(e) =>
              setConsulta((actual) => ({
                ...actual,
                limite: Number(e.target.value),
                pagina: 1,
              }))
            }
          >
            {[2, 5, 10, 20].map((limite) => (
              <option key={limite} value={limite}>
                {limite}
              </option>
            ))}
          </select>
        </div>
      </div>
      {cargando && (
        <p className="cargando" role="status">
          <span className="indicador-carga" />
          Cargando tus temas…
        </p>
      )}
      {error && (
        <div className="error-temas" role="alert">
          <p>
            No se pudieron cargar tus temas. Comprueba tu conexión y vuelve a
            intentarlo.
          </p>
          <button
            className="boton-secundario"
            onClick={() => setRevision((valor) => valor + 1)}
          >
            Volver a intentar
          </button>
        </div>
      )}
      {pagina && (
        <>
          <div className="cabecera-resultados-temas">
            <p
              ref={resumen}
              tabIndex={-1}
              className="resumen-temas"
              role="status"
            >
              {pagina.total}{" "}
              {pagina.total === 1 ? "tema encontrado" : "temas encontrados"}
              {consulta.buscar && <> · Título: «{consulta.buscar}»</>}
              {consulta.estado && <> · {estadosTrabajo[consulta.estado]}</>}
            </p>
            <Ayuda
              nombre={
                papelera
                  ? "¿Cómo funciona la Papelera?"
                  : "¿Qué significa cada estado?"
              }
            >
              {papelera ? (
                <>
                  <p>
                    La Papelera reúne los temas que retiraste de Mis temas. No
                    son visibles en el portal público y conservan su contenido,
                    estados, imágenes e historial.
                  </p>
                  <dl>
                    <dt>Consultar</dt>
                    <dd>
                      Abre el contenido conservado y su historial sin editarlo.
                    </dd>
                    <dt>Restaurar</dt>
                    <dd>
                      Devuelve el tema a Mis temas sin publicarlo ni reactivar
                      horarios. Necesitas un cupo entre tus cinco borradores
                      activos. Si la versión estaba cerrada, se prepara un nuevo
                      borrador y se conserva la anterior.
                    </dd>
                    <dt>Eliminar definitivamente</dt>
                    <dd>
                      Solo se permite en borradores nunca enviados a revisión.
                      No se puede deshacer. Se conserva la auditoría y las
                      imágenes reutilizables de la biblioteca. Los temas con
                      historial editorial no se eliminan.
                    </dd>
                    <dt>Confirmación por título</dt>
                    <dd>
                      Escribe exactamente el título del tema para restaurar o
                      eliminar. Si cambió la versión o se ocupa el último cupo,
                      actualiza el listado antes de intentarlo otra vez.
                    </dd>
                  </dl>
                </>
              ) : (
                <>
                  <dl>
                    <dt>Borrador</dt>
                    <dd>
                      Versión en preparación que todavía no se ha enviado a
                      revisión.
                    </dd>
                    <dt>Devuelta</dt>
                    <dd>
                      Versión que el Supervisor devolvió con observaciones para
                      que la corrijas.
                    </dd>
                    <dt>Pendiente de aprobación</dt>
                    <dd>
                      Enviada al Supervisor. Puedes consultarla, pero sus datos
                      e imágenes están bloqueados para edición.
                    </dd>
                    <dt>Cerrada</dt>
                    <dd>
                      Versión de trabajo cerrada. Consulta su estado de
                      publicación y el historial.
                    </dd>
                  </dl>
                  <p>
                    El estado de trabajo corresponde a la última versión. Una
                    noticia puede seguir publicada mientras preparas una
                    corrección en borrador.
                  </p>
                </>
              )}
            </Ayuda>
          </div>
          {pagina.elementos.length ? (
            <>
              <div className="tabla-temas-contenedor">
                <table className="tabla-temas">
                  <caption className="solo-lectores">
                    Temas propios del Editor
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Título</th>
                      <th scope="col">Formato</th>
                      <th scope="col">Estado de trabajo</th>
                      <th scope="col">Última actualización</th>
                      <th scope="col">Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagina.elementos.map((tema) => {
                      const version = tema.versiones[0];
                      return (
                        <tr key={tema.id_noticia}>
                          <td data-label="Título">
                            <strong className="titulo-registro-tema">
                              <a
                                href={
                                  (papelera ? "#papelera/" : "#noticia/") +
                                  tema.id_noticia
                                }
                              >
                                {version?.titulo ?? "Sin título disponible"}
                              </a>
                            </strong>
                            {version?.resumen_breve && (
                              <p className="resumen-registro-tema">
                                {version.resumen_breve}
                              </p>
                            )}
                            <span className="publicacion-tema">
                              {publicaciones[tema.estado_publicacion] ??
                                tema.estado_publicacion.replaceAll("_", " ")}
                              {version && <> · Versión {version.numero}</>}
                            </span>
                            <a
                              className="enlace-previa-tema"
                              href={
                                (papelera ? "#papelera/" : "#vista-previa/") +
                                tema.id_noticia
                              }
                            >
                              {papelera
                                ? "Consultar contenido conservado"
                                : "Vista previa guardada"}
                            </a>
                          </td>
                          <td data-label="Formato">
                            {version?.formato
                              ? formatos[version.formato]
                              : "Por definir"}
                          </td>
                          <td data-label="Estado de trabajo">
                            <span
                              className={
                                "estado-tema " +
                                (version?.estado_trabajo === "devuelta"
                                  ? "tema-devuelto"
                                  : version?.estado_trabajo ===
                                      "pendiente_aprobacion"
                                    ? "tema-pendiente"
                                    : version?.estado_trabajo === "cerrada"
                                      ? "tema-cerrado"
                                      : "tema-borrador")
                              }
                            >
                              {version
                                ? (estadosTrabajo[version.estado_trabajo] ??
                                  "Estado por consultar")
                                : "Sin versión disponible"}
                            </span>
                          </td>
                          <td data-label="Última actualización">
                            <time dateTime={tema.actualizada_en}>
                              {mostrarFecha(tema.actualizada_en)}
                            </time>
                          </td>
                          <td data-label="Acción">
                            <div className="acciones-registro-tema">
                              <a
                                className="accion-tabla"
                                href={
                                  (papelera ? "#papelera/" : "#noticia/") +
                                  tema.id_noticia
                                }
                              >
                                <IconoAccion
                                  tipo={
                                    papelera ||
                                    !["borrador", "devuelta"].includes(
                                      version?.estado_trabajo ?? "",
                                    )
                                      ? "consultar"
                                      : "editar"
                                  }
                                />
                                {papelera
                                  ? "Consultar"
                                  : version?.estado_trabajo === "devuelta"
                                    ? "Corregir"
                                    : version?.estado_trabajo === "borrador"
                                      ? "Editar"
                                      : "Consultar"}
                              </a>
                              {!papelera &&
                                version &&
                                !["publicada", "programada"].includes(
                                  tema.estado_publicacion,
                                ) &&
                                version.estado_trabajo !==
                                  "pendiente_aprobacion" && (
                                  <button
                                    type="button"
                                    className="accion-tabla"
                                    aria-label="Enviar a Papelera"
                                    title="Enviar a Papelera"
                                    onClick={(e) => {
                                      botonRetiro.current = e.currentTarget;
                                      setAccionPapelera("retirar");
                                      setConfirmacionTitulo("");
                                      setErrorRetiro("");
                                      setPorRetirar(tema);
                                    }}
                                  >
                                    <IconoAccion tipo="papelera" />
                                    Papelera
                                  </button>
                                )}
                              {papelera && (
                                <>
                                  <button
                                    type="button"
                                    className="accion-tabla"
                                    onClick={(e) => {
                                      botonRetiro.current = e.currentTarget;
                                      setAccionPapelera("restaurar");
                                      setConfirmacionTitulo("");
                                      setErrorRetiro("");
                                      setPorRetirar(tema);
                                    }}
                                  >
                                    <IconoAccion tipo="restaurar" />
                                    Restaurar
                                  </button>
                                  <button
                                    type="button"
                                    className="accion-tabla"
                                    aria-label="Eliminar definitivamente"
                                    disabled={
                                      !tema.puede_eliminar_definitivamente
                                    }
                                    title={
                                      tema.puede_eliminar_definitivamente
                                        ? "Eliminar este borrador definitivamente"
                                        : "Se conserva porque tiene historial editorial"
                                    }
                                    onClick={(e) => {
                                      botonRetiro.current = e.currentTarget;
                                      setAccionPapelera("eliminar");
                                      setConfirmacionTitulo("");
                                      setErrorRetiro("");
                                      setPorRetirar(tema);
                                    }}
                                  >
                                    <IconoAccion tipo="papelera" />
                                    Eliminar
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <nav
                className="paginacion-temas"
                aria-label={
                  papelera
                    ? "Paginación de Papelera"
                    : "Paginación de mis temas"
                }
              >
                <span>
                  Mostrando {(pagina.pagina - 1) * pagina.limite + 1}–
                  {Math.min(pagina.pagina * pagina.limite, pagina.total)} de{" "}
                  {pagina.total}
                </span>
                <div>
                  <button
                    className="boton-secundario"
                    disabled={cargando || pagina.pagina <= 1}
                    onClick={() => cambiarPagina(pagina.pagina - 1)}
                  >
                    Anterior
                  </button>
                  <span aria-live="polite">
                    Página {pagina.pagina} de {pagina.total_paginas}
                  </span>
                  <button
                    className="boton-secundario"
                    disabled={cargando || pagina.pagina >= pagina.total_paginas}
                    onClick={() => cambiarPagina(pagina.pagina + 1)}
                  >
                    Siguiente
                  </button>
                </div>
              </nav>
            </>
          ) : (
            <div className="temas-vacios">
              <h2>
                {consulta.buscar || consulta.estado
                  ? "No hay coincidencias"
                  : papelera
                    ? "La Papelera está vacía"
                    : "Todavía no tienes temas"}
              </h2>
              <p>
                {consulta.buscar || consulta.estado
                  ? "Prueba con otro título o cambia el estado seleccionado."
                  : papelera
                    ? "Los temas que envíes a Papelera aparecerán aquí para consulta."
                    : "Aquí aparecerán tus noticias con su estado de trabajo y publicación."}
              </p>
              {(consulta.buscar || consulta.estado) && (
                <button className="boton-secundario" onClick={limpiar}>
                  Limpiar filtros
                </button>
              )}
            </div>
          )}
        </>
      )}
      <dialog
        ref={dialogoRetiro}
        className="dialogo-catalogo"
        aria-labelledby="titulo-papelera-confirmar"
        onCancel={(e) => {
          if (ocupadoRetiro.current) e.preventDefault();
        }}
        onClose={() => {
          setPorRetirar(null);
          botonRetiro.current?.focus();
        }}
      >
        <h2 id="titulo-papelera-confirmar">
          {accionPapelera === "restaurar"
            ? "Restaurar tema"
            : accionPapelera === "eliminar"
              ? "Eliminar borrador definitivamente"
              : "Enviar tema a Papelera"}
        </h2>
        <p>
          <strong>{porRetirar?.versiones[0]?.titulo}</strong>
        </p>
        <p>
          {accionPapelera === "restaurar"
            ? "Volverá a Mis temas sin publicarse ni reactivar horarios. Si su última versión estaba cerrada, se preparará un nuevo borrador conservando la versión anterior. Se necesita un cupo disponible entre tus cinco borradores activos."
            : accionPapelera === "eliminar"
              ? "Esta acción no se puede deshacer. Se eliminarán el borrador y sus versiones; se conservará un registro de auditoría. Las imágenes reutilizables seguirán en la biblioteca."
              : "Dejará de aparecer en Mis temas. El contenido, las imágenes, los estados y el historial se conservarán en Papelera, desde donde podrás restaurarlo."}
        </p>
        <label
          className="confirmacion-papelera"
          htmlFor="confirmar-titulo-papelera"
        >
          Escribe el título exacto para confirmar
          <input
            autoFocus
            id="confirmar-titulo-papelera"
            autoComplete="off"
            maxLength={140}
            value={confirmacionTitulo}
            disabled={retirando}
            onChange={(e) => setConfirmacionTitulo(e.target.value)}
          />
        </label>
        {errorRetiro && <p role="alert">{errorRetiro}</p>}
        <div className="acciones-cabecera-temas">
          <button
            type="button"
            className="boton-secundario"
            disabled={retirando}
            onClick={cerrarRetiro}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="boton-principal"
            disabled={
              retirando ||
              !porRetirar ||
              confirmacionTitulo !== porRetirar.versiones[0]?.titulo
            }
            onClick={() => void enviarPapelera()}
          >
            {retirando
              ? "Procesando…"
              : accionPapelera === "restaurar"
                ? "Restaurar tema"
                : accionPapelera === "eliminar"
                  ? "Eliminar definitivamente"
                  : "Enviar a Papelera"}
          </button>
        </div>
      </dialog>
    </section>
  );
}
