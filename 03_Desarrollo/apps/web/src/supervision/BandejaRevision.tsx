import { IndicadorActualizacion } from "../editorial/IndicadorActualizacion";
import { Ayuda } from "../editorial/Ayuda";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  apiEditorial,
  esErrorAcceso,
  mensajeError,
} from "../editorial/api-editorial";
import { estadosTrabajo, mostrarFechaEditorial } from "../editorial/propuesta";
import { formatos } from "../editorial/modelos";
import type { ContextoEditorial } from "../editorial/modelos";
import { estadosPublicacion } from "./modelos";
import type { PaginaRevision } from "./modelos";
import "../temas/mis-temas.css";
import "./supervision.css";
const inicial = {
  buscar: "",
  estado: "todos",
  publicacion: "",
  seccion: "",
};
export function BandejaRevision({
  actividad,
  accesoRechazado,
}: ContextoEditorial) {
  const [filtros, setFiltros] = useState(inicial),
    [consulta, setConsulta] = useState({ ...inicial, pagina: 1, limite: 5 });
  const [datos, setDatos] = useState<PaginaRevision | null>(null),
    [secciones, setSecciones] = useState<
      { id_seccion: string; nombre_seccion: string }[]
    >([]);
  const [cargando, setCargando] = useState(true),
    [error, setError] = useState(""),
    [recarga, setRecarga] = useState(0);
  const [estadoMostrado, setEstadoMostrado] = useState(inicial.estado);
  const resumen = useRef<HTMLParagraphElement>(null),
    enfocar = useRef(false);
  useEffect(() => {
    const c = new AbortController();
    setCargando(true);
    setError("");
    const q = new URLSearchParams({
      estado_trabajo: consulta.estado,
      pagina: String(consulta.pagina),
      limite: String(consulta.limite),
    });
    if (consulta.buscar.trim()) q.set("buscar", consulta.buscar.trim());
    if (consulta.publicacion) q.set("estado_publicacion", consulta.publicacion);
    if (consulta.seccion) q.set("id_seccion", consulta.seccion);
    void Promise.all([
      apiEditorial<PaginaRevision>("supervision/noticias?" + q, c.signal),
      apiEditorial<typeof secciones>("catalogos/secciones", c.signal),
    ])
      .then(([r, s]) => {
        if (c.signal.aborted) return;
        if (consulta.pagina > Math.max(1, r.total_paginas)) {
          setConsulta((x) => ({ ...x, pagina: Math.max(1, r.total_paginas) }));
          return;
        }
        setDatos(r);
        setEstadoMostrado(consulta.estado);
        setSecciones(s);
        actividad();
      })
      .catch((e: unknown) => {
        if (!c.signal.aborted) {
          if (esErrorAcceso(e)) accesoRechazado();
          else setError(mensajeError(e));
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setCargando(false);
      });
    return () => c.abort();
  }, [consulta, recarga, actividad, accesoRechazado]);
  useEffect(() => {
    if (datos && enfocar.current) {
      resumen.current?.focus({ preventScroll: true });
      enfocar.current = false;
    }
  }, [datos]);
  function aplicar(e: FormEvent) {
    e.preventDefault();
    enfocar.current = true;
    setConsulta({ ...filtros, pagina: 1, limite: consulta.limite });
  }
  return (
    <section
      className="mis-temas supervision"
      aria-labelledby="titulo-bandeja"
      aria-busy={cargando}
    >
      <div className="titulo-temas">
        <div>
          <span className="etiqueta">Espacio del Supervisor</span>
          <h1 id="titulo-bandeja">Bandeja de revisión</h1>
          <p>
            Revisa los envíos del equipo y registra tus decisiones editoriales.
          </p>
        </div>
        <div className="acciones-cabecera-temas">
        <button
          className="boton-secundario"
          disabled={cargando}
          onClick={() => setRecarga((x) => x + 1)}
        >
          Actualizar bandeja
        </button>
        </div>
      </div>
      <p className="alcance-resumen">
        Resumen de toda la bandeja · selecciona una tarjeta para consultar sus
        temas.
      </p>
      <nav
        className="tarjetas-resumen resumen-supervision"
        aria-label="Vistas rápidas de revisión"
      >
        {[
          ["", "Pendientes"],
          ["programada", "Programadas"],
          ["publicada", "Publicadas"],
          ["despublicada", "Despublicadas"],
          ["expirada", "Expiradas"],
        ].map(([valor, texto]) => (
          <button
            type="button"
            className="tarjeta-revision"
            key={texto}
            aria-label={texto}
            aria-pressed={
              consulta.publicacion === valor &&
              consulta.estado === (valor ? "todos" : "pendiente_aprobacion")
            }
            onClick={() => {
              const siguiente = {
                ...inicial,
                estado: valor ? "todos" : "pendiente_aprobacion",
                publicacion: valor,
              };
              setFiltros(siguiente);
              setConsulta({ ...siguiente, pagina: 1, limite: consulta.limite });
            }}
          >
            <span>{texto}</span>
            <strong>{datos?.resumen?.[valor || "pendientes"] ?? "—"}</strong>
            <small>Consultar temas →</small>
          </button>
        ))}
      </nav>
      <form
        className="filtros-temas filtros-supervision"
        aria-label="Filtrar bandeja de revisión"
        onSubmit={aplicar}
      >
        <div className="campo-temas">
          <label htmlFor="buscar-revision">Buscar por título</label>
          <input
            id="buscar-revision"
            type="search"
            placeholder="Escribe parte del título"
            value={filtros.buscar}
            onChange={(e) => setFiltros({ ...filtros, buscar: e.target.value })}
          />
        </div>
        <div className="campo-temas">
          <label htmlFor="estado-revision">Estado de trabajo</label>
          <select
            id="estado-revision"
            value={filtros.estado}
            onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })}
          >
            {["pendiente_aprobacion", "devuelta", "cerrada", "todos"].map(
              (x) => (
                <option key={x} value={x}>
                  {estadosTrabajo[x] ?? "Todos los estados"}
                </option>
              ),
            )}
          </select>
        </div>
        <div className="campo-temas">
          <label htmlFor="publicacion-revision">Estado de publicación</label>
          <select
            id="publicacion-revision"
            value={filtros.publicacion}
            onChange={(e) =>
              setFiltros({ ...filtros, publicacion: e.target.value })
            }
          >
            <option value="">Todos</option>
            {Object.entries(estadosPublicacion).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="campo-temas">
          <label htmlFor="seccion-revision">Sección</label>
          <select
            id="seccion-revision"
            value={filtros.seccion}
            onChange={(e) =>
              setFiltros({ ...filtros, seccion: e.target.value })
            }
          >
            <option value="">Todas</option>
            {secciones.map((s) => (
              <option key={s.id_seccion} value={s.id_seccion}>
                {s.nombre_seccion}
              </option>
            ))}
          </select>
        </div>
        <button className="boton-principal aplicar-temas">
          Aplicar filtros
        </button>
        <button
          type="button"
          className="boton-secundario"
          onClick={() => {
            const limpios = { ...inicial, estado: "todos" };
            setFiltros(limpios);
            setConsulta({ ...limpios, pagina: 1, limite: consulta.limite });
          }}
        >
          Limpiar filtros
        </button>
      </form>
      <div className="opciones-temas">
        <p>
          Primero los pendientes que llevan más tiempo esperando. Los borradores
          nunca enviados y Papelera no aparecen aquí.
        </p>
        <div className="tamano-pagina">
          <label htmlFor="limite-revision">Temas por página</label>
          <select
            id="limite-revision"
            value={consulta.limite}
            onChange={(e) =>
              setConsulta({
                ...consulta,
                pagina: 1,
                limite: Number(e.target.value),
              })
            }
          >
            {[2, 5, 10, 20].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
      </div>
      <IndicadorActualizacion
        cargando={cargando}
        mensaje={datos ? "Actualizando bandeja…" : "Cargando bandeja…"}
      />
      {error && (
        <div role="alert" className="mensaje mensaje-denegada">
          <p>{error}</p>
          <button
            className="boton-secundario"
            onClick={() => setRecarga((x) => x + 1)}
          >
            Volver a intentar
          </button>
        </div>
      )}
      {datos && (
        <>
          <div className="cabecera-resultados-temas">
            <p
              ref={resumen}
              tabIndex={-1}
              className="resumen-temas"
              role="status"
            >
              {datos.total}{" "}
              {datos.total === 1 ? "tema encontrado" : "temas encontrados"} ·{" "}
              {estadosTrabajo[estadoMostrado] ?? "Todos los estados"}
            </p>
            <Ayuda nombre="¿Qué significa cada estado en la bandeja de revisión?">
              <p>
                Como Supervisor puedes revisar los envíos de los Editores de tu equipo. Los borradores nunca enviados y los temas de Papelera quedan fuera de esta bandeja.
              </p>
              <p>
                Las tarjetas cuentan toda tu bandeja, sin aplicar la búsqueda ni
                la paginación. Al elegir una tarjeta se limpian los filtros
                anteriores. Una noticia publicada puede tener una corrección
                pendiente: los grupos no se suman como un total único.
              </p>
              <dl>
                <dt>Pendiente de aprobación</dt>
                <dd>
                  Envío que puedes aprobar o devolver. El Editor no puede
                  modificarlo.
                </dd>
                <dt>Devuelta</dt>
                <dd>
                  El Editor debe corregir las observaciones y reenviar. Ya no
                  requiere una decisión hasta el reenvío.
                </dd>
                <dt>Cerrada</dt>
                <dd>
                  Versión aprobada e inmutable. Consulta si está publicada o
                  tiene una programación autorizada.
                </dd>
                <dt>Programada</dt>
                <dd>
                  Publicación aprobada pendiente de su horario. El servidor
                  comprueba las publicaciones aprobadas cuando llega su horario.
                </dd>
                <dt>Publicada</dt>
                <dd>
                  La versión pública está visible mientras siga vigente. Su
                  estado es independiente de una corrección en borrador.
                </dd>
                <dt>Despublicada</dt>
                <dd>
                  Retirada por un responsable autorizado, con motivo en el historial. Se
                  conserva internamente.
                </dd>
                <dt>Expirada</dt>
                <dd>
                  La vigencia terminó y dejó de mostrarse al público. Su
                  contenido se conserva.
                </dd>
              </dl>
              <p>
                La bandeja inicia mostrando todos los estados. Usa los filtros
                para consultar otras etapas. El estado de publicación es
                independiente del trabajo de la versión.
              </p>
            </Ayuda>
          </div>
          {datos.total === 0 ? (
            <div className="bloque-editorial">
              <h2>No hay temas para estos filtros</h2>
              <p>
                Cuando un Editor envíe una noticia a revisión, aparecerá en
                Pendiente de aprobación.
              </p>
            </div>
          ) : (
            <div className="tabla-temas-contenedor">
              <table className="tabla-temas">
                <caption className="solo-lectores">
                  Envíos del equipo editorial
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Título</th>
                    <th scope="col">Editor</th>
                    <th scope="col">Estado de trabajo</th>
                    <th scope="col">Última actualización</th>
                  </tr>
                </thead>
                <tbody>
                  {datos.elementos.map((n) => {
                    const v = n.versiones[0];
                    return (
                      <tr key={n.id_noticia}>
                        <td>
                          <a href={"#revision/" + n.id_noticia}>{v.titulo}</a>
                          <p className="resumen-registro-tema">
                            {v.resumen_breve}
                          </p>
                          <small className="publicacion-tema">
                            <strong>Publicación: </strong>
                            {estadosPublicacion[n.estado_publicacion] ?? n.estado_publicacion}
                          </small>
                          <small>
                            {v.formato
                              ? formatos[v.formato]
                              : "Formato por definir"}{" "}
                            ·{" "}
                            Versión {v.numero}
                          </small>
                        </td>
                        <td data-label="Editor">
                          {n.editor?.nombre_usuario ?? "Editor responsable"}
                        </td>
                        <td data-label="Estado de trabajo">
                          <span
                            className={
                              "estado-tema " +
                              (v.estado_trabajo === "pendiente_aprobacion"
                                ? "tema-pendiente"
                                : v.estado_trabajo === "devuelta"
                                  ? "tema-devuelto"
                                  : "tema-cerrado")
                            }
                          >
                            {estadosTrabajo[v.estado_trabajo] ??
                              v.estado_trabajo}
                          </span>
                        </td>
                        <td data-label="Última actualización">
                          {mostrarFechaEditorial(n.actualizada_en)}
                          <small>Hora de Perú</small>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {datos.total > 0 && (
            <nav
              className="paginacion-temas"
              aria-label="Paginación de bandeja"
            >
              <button
                className="boton-secundario"
                disabled={cargando || consulta.pagina <= 1}
                onClick={() => {
                  enfocar.current = true;
                  setConsulta((x) => ({ ...x, pagina: x.pagina - 1 }));
                }}
              >
                Anterior
              </button>
              <span>
                Página {datos.pagina} de {datos.total_paginas}
              </span>
              <button
                className="boton-secundario"
                disabled={cargando || consulta.pagina >= datos.total_paginas}
                onClick={() => {
                  enfocar.current = true;
                  setConsulta((x) => ({ ...x, pagina: x.pagina + 1 }));
                }}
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
