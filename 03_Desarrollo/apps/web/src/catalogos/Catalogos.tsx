import { Ayuda } from "../editorial/Ayuda";
import { useCallback, useEffect, useRef, useState } from "react";
import { DialogoCatalogo } from "./DialogoCatalogo";
import type { EdicionCatalogo } from "./DialogoCatalogo";
import { ErrorCatalogo, solicitarCatalogo } from "./api-catalogos";
import type {
  Categoria,
  Etiqueta,
  RegistroCatalogo,
  Seccion,
  TipoCatalogo,
} from "./api-catalogos";
import "./catalogos.css";

const textoBusqueda = (texto: string) =>
  texto.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const ordenar = (a: { orden: number }, b: { orden: number }) =>
  a.orden - b.orden;

function EstadoRegistro({ activo }: { activo: boolean }) {
  return (
    <span
      className={
        "estado-registro " + (activo ? "registro-activo" : "registro-inactivo")
      }
    >
      <span aria-hidden="true" />
      {activo ? "Activa" : "Inactiva"}
    </span>
  );
}

export function Catalogos({
  accesoRechazado,
  actividad,
  cambios,
}: {
  accesoRechazado: () => void;
  actividad: () => void;
  cambios?: (valor: boolean) => void;
}) {
  const [secciones, setSecciones] = useState<Seccion[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [etiquetas, setEtiquetas] = useState<Etiqueta[]>([]);
  const [vista, setVista] = useState<"secciones" | "etiquetas">("secciones");
  const [buscar, setBuscar] = useState("");
  const [estado, setEstado] = useState("todos");
  const [cargando, setCargando] = useState(true);
  const [cargado, setCargado] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [edicion, setEdicion] = useState<EdicionCatalogo | null>(null);
  const peticion = useRef<AbortController | null>(null);

  const cargar = useCallback(() => {
    peticion.current?.abort();
    const controlador = new AbortController();
    peticion.current = controlador;
    setCargando(true);
    setError("");
    void Promise.all([
      solicitarCatalogo<Seccion[]>(
        "administracion/secciones",
        controlador.signal,
      ),
      solicitarCatalogo<Categoria[]>(
        "administracion/categorias",
        controlador.signal,
      ),
      solicitarCatalogo<Etiqueta[]>(
        "administracion/etiquetas",
        controlador.signal,
      ),
    ])
      .then(([s, c, e]) => {
        if (controlador.signal.aborted) return;
        setSecciones(s);
        setCategorias(c);
        setEtiquetas(e);
        setCargado(true);
        actividad();
      })
      .catch((fallo: unknown) => {
        if (controlador.signal.aborted) return;
        if (fallo instanceof ErrorCatalogo && [401, 403].includes(fallo.codigo))
          accesoRechazado();
        else
          setError(
            "No se pudieron cargar los catálogos. Comprueba tu conexión y vuelve a intentarlo.",
          );
      })
      .finally(() => {
        if (peticion.current === controlador) setCargando(false);
      });
  }, [actividad, accesoRechazado]);

  useEffect(() => {
    cargar();
    return () => peticion.current?.abort();
  }, [cargar]);

  function abrir(datos: EdicionCatalogo) {
    setMensaje("");
    setEdicion(datos);
  }

  function guardado(
    tipo: TipoCatalogo,
    registro: RegistroCatalogo,
    aviso: string,
  ) {
    if (tipo === "seccion") {
      const seccion = registro as Seccion;
      setSecciones((actuales) =>
        [
          ...actuales.filter((s) => s.id_seccion !== seccion.id_seccion),
          seccion,
        ].sort(
          (a, b) =>
            ordenar(a, b) ||
            a.nombre_seccion.localeCompare(b.nombre_seccion, "es"),
        ),
      );
    } else if (tipo === "categoria") {
      const categoria = registro as Categoria;
      setCategorias((actuales) =>
        [
          ...actuales.filter((c) => c.id_categoria !== categoria.id_categoria),
          categoria,
        ].sort(
          (a, b) =>
            ordenar(a, b) ||
            a.nombre_categoria.localeCompare(b.nombre_categoria, "es"),
        ),
      );
    } else {
      const etiqueta = registro as Etiqueta;
      setEtiquetas((actuales) =>
        [
          ...actuales.filter((e) => e.id_etiqueta !== etiqueta.id_etiqueta),
          etiqueta,
        ].sort((a, b) =>
          a.nombre_etiqueta.localeCompare(b.nombre_etiqueta, "es"),
        ),
      );
    }
    setEdicion(null);
    setMensaje(aviso);
    actividad();
  }

  function eliminado(tipo: TipoCatalogo, id: string) {
    if (tipo === "seccion")
      setSecciones((v) => v.filter((r) => r.id_seccion !== id));
    else if (tipo === "categoria")
      setCategorias((v) => v.filter((r) => r.id_categoria !== id));
    else setEtiquetas((v) => v.filter((r) => r.id_etiqueta !== id));
    setEdicion(null);
    setMensaje(
      "Registro eliminado. Su acción queda en el historial administrativo.",
    );
    actividad();
  }

  const busqueda = textoBusqueda(buscar.trim());
  const coincideEstado = (activo: boolean) =>
    estado === "todos" || activo === (estado === "activas");
  const seccionesVisibles = secciones.filter(
    (seccion) =>
      coincideEstado(seccion.activo) &&
      (textoBusqueda(seccion.nombre_seccion).includes(busqueda) ||
        categorias.some(
          (c) =>
            c.id_seccion === seccion.id_seccion &&
            textoBusqueda(c.nombre_categoria).includes(busqueda),
        )),
  );
  const etiquetasVisibles = etiquetas.filter(
    (etiqueta) =>
      coincideEstado(etiqueta.activo) &&
      textoBusqueda(etiqueta.nombre_etiqueta).includes(busqueda),
  );

  function cambiarVista(nueva: "secciones" | "etiquetas") {
    setVista(nueva);
    setBuscar("");
    setEstado("todos");
    setMensaje("");
  }

  return (
    <section className="catalogos" aria-labelledby="titulo-catalogos">
      <div className="titulo-catalogos">
        <div>
          <span className="etiqueta">Administración</span>
          <div className="titulo-con-ayuda">
            <h1 id="titulo-catalogos">Catálogos</h1>
            <Ayuda nombre="Cómo gestionar los catálogos">
              <p>
                Como Superadministrador administras los catálogos disponibles para todos los equipos. Las secciones agrupan las noticias. Cada categoría pertenece a
                una sección; las etiquetas permiten relacionar temas.
              </p>
              <p>
                Los registros activos están disponibles para nuevas selecciones.
                Desactivar evita nuevos usos y conserva las noticias existentes.
              </p>
              <p>
                Para eliminar, primero desactiva el registro y confirma su
                nombre. No se pueden eliminar registros utilizados por noticias
                ni secciones con categorías.
              </p>
              <p>
                La búsqueda y el filtro de estado se aplican al catálogo que
                estás consultando. En Secciones y categorías puedes buscar por cualquiera de los dos nombres; en Etiquetas, por nombre de etiqueta.
              </p>
            </Ayuda>
          </div>
          <p>
            Organiza las secciones, categorías y etiquetas que utiliza el equipo
            editorial.
          </p>
        </div>
        <button
          className="boton-secundario"
          onClick={cargar}
          disabled={cargando}
        >
          {cargando ? "Actualizando…" : "Actualizar"}
        </button>
      </div>
      <nav className="selector-catalogos" aria-label="Tipo de catálogo">
        <button
          aria-pressed={vista === "secciones"}
          onClick={() => cambiarVista("secciones")}
        >
          Secciones y categorías
        </button>
        <button
          aria-pressed={vista === "etiquetas"}
          onClick={() => cambiarVista("etiquetas")}
        >
          Etiquetas
        </button>
      </nav>
      {mensaje && (
        <div className="mensaje exito-catalogo" role="status">
          {mensaje}
        </div>
      )}
      {error && (
        <div className="error-catalogo" role="alert">
          <p>{error}</p>
          <button className="boton-secundario" onClick={cargar}>
            Volver a intentar
          </button>
        </div>
      )}
      {cargando && !cargado && (
        <p className="cargando" role="status">
          <span className="indicador-carga" />
          Cargando catálogos…
        </p>
      )}
      {cargado && (
        <>
          <div className="barra-catalogos">
            <div className="filtros-catalogos">
              <div className="campo-catalogo">
                <label htmlFor="buscar-catalogo">
                  {vista === "secciones"
                    ? "Buscar sección o categoría"
                    : "Buscar etiqueta"}
                </label>
                <input
                  id="buscar-catalogo"
                  type="search"
                  value={buscar}
                  onChange={(e) => setBuscar(e.target.value)}
                  placeholder={
                    vista === "secciones"
                      ? "Nombre de sección o categoría"
                      : "Nombre de etiqueta"
                  }
                />
              </div>
              <div className="campo-catalogo">
                <label htmlFor="estado-catalogo">
                  {vista === "secciones"
                    ? "Estado de sección"
                    : "Estado de etiqueta"}
                </label>
                <select
                  id="estado-catalogo"
                  value={estado}
                  onChange={(e) => setEstado(e.target.value)}
                >
                  <option value="todos">Todos</option>
                  <option value="activas">Activas</option>
                  <option value="inactivas">Inactivas</option>
                </select>
              </div>
            </div>
            <button
              className="boton-principal crear-catalogo"
              onClick={() =>
                abrir({
                  modo: "crear",
                  tipo: vista === "secciones" ? "seccion" : "etiqueta",
                  nombre: "",
                  orden: 0,
                })
              }
            >
              <span aria-hidden="true">+</span>
              {vista === "secciones" ? "Crear sección" : "Crear etiqueta"}
            </button>
          </div>
          <p className="resumen-catalogos">
            {vista === "secciones"
              ? seccionesVisibles.length +
                (seccionesVisibles.length === 1 ? " sección" : " secciones")
              : etiquetasVisibles.length +
                (etiquetasVisibles.length === 1 ? " etiqueta" : " etiquetas")}
          </p>
          {vista === "secciones" ? (
            <div className="lista-secciones">
              {seccionesVisibles.map((seccion) => {
                const hijas = categorias.filter(
                  (c) =>
                    c.id_seccion === seccion.id_seccion &&
                    (textoBusqueda(seccion.nombre_seccion).includes(busqueda) ||
                      textoBusqueda(c.nombre_categoria).includes(busqueda)),
                );
                const datos = {
                  tipo: "seccion" as const,
                  id: seccion.id_seccion,
                  nombre: seccion.nombre_seccion,
                  orden: seccion.orden,
                  activo: seccion.activo,
                };
                return (
                  <article
                    className="tarjeta-seccion"
                    key={seccion.id_seccion}
                    aria-label={"Sección " + seccion.nombre_seccion}
                  >
                    <div className="seccion-cabecera">
                      <div>
                        <h2>{seccion.nombre_seccion}</h2>
                        <span className="orden-registro">
                          Orden {seccion.orden}
                        </span>
                      </div>
                      <div className="acciones-registro">
                        <EstadoRegistro activo={seccion.activo} />
                        <button
                          className="accion-catalogo"
                          aria-label={
                            "Editar sección " + seccion.nombre_seccion
                          }
                          onClick={() => abrir({ ...datos, modo: "editar" })}
                        >
                          Editar sección
                        </button>
                        <button
                          className="accion-catalogo"
                          aria-label={
                            (seccion.activo ? "Desactivar" : "Reactivar") +
                            " sección " +
                            seccion.nombre_seccion
                          }
                          onClick={() => abrir({ ...datos, modo: "estado" })}
                        >
                          {seccion.activo ? "Desactivar" : "Reactivar"}
                        </button>
                        {!seccion.activo && (
                          <button
                            className="accion-catalogo accion-eliminar"
                            aria-label={
                              "Eliminar sección " + seccion.nombre_seccion
                            }
                            onClick={() =>
                              abrir({ ...datos, modo: "eliminar" })
                            }
                          >
                            Eliminar
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="categorias-cabecera">
                      <h3>Categorías</h3>
                      <button
                        className="accion-catalogo"
                        disabled={!seccion.activo}
                        title={
                          seccion.activo
                            ? undefined
                            : "Activa la sección para añadir categorías"
                        }
                        onClick={() =>
                          abrir({
                            modo: "crear",
                            tipo: "categoria",
                            nombre: "",
                            orden: 0,
                            seccion,
                          })
                        }
                      >
                        + Añadir categoría
                      </button>
                    </div>
                    {!seccion.activo && (
                      <p className="nota-seccion-inactiva">
                        Esta sección y sus categorías no están disponibles para
                        nuevas selecciones. Activa la sección para añadir o
                        reactivar categorías.
                      </p>
                    )}
                    {hijas.length ? (
                      <ul className="lista-categorias">
                        {hijas.map((categoria) => {
                          const datosCategoria = {
                            tipo: "categoria" as const,
                            id: categoria.id_categoria,
                            nombre: categoria.nombre_categoria,
                            orden: categoria.orden,
                            activo: categoria.activo,
                            seccion,
                          };
                          return (
                            <li key={categoria.id_categoria}>
                              <div className="nombre-categoria">
                                <span>{categoria.nombre_categoria}</span>
                                <small>Orden {categoria.orden}</small>
                              </div>
                              <div className="acciones-registro">
                                <EstadoRegistro activo={categoria.activo} />
                                <button
                                  className="accion-catalogo"
                                  aria-label={
                                    "Editar categoría " +
                                    categoria.nombre_categoria
                                  }
                                  onClick={() =>
                                    abrir({ ...datosCategoria, modo: "editar" })
                                  }
                                >
                                  Editar
                                </button>
                                <button
                                  className="accion-catalogo"
                                  disabled={
                                    !categoria.activo && !seccion.activo
                                  }
                                  aria-label={
                                    (categoria.activo
                                      ? "Desactivar"
                                      : "Reactivar") +
                                    " categoría " +
                                    categoria.nombre_categoria
                                  }
                                  onClick={() =>
                                    abrir({ ...datosCategoria, modo: "estado" })
                                  }
                                >
                                  {categoria.activo
                                    ? "Desactivar"
                                    : "Reactivar"}
                                </button>
                                {!categoria.activo && (
                                  <button
                                    className="accion-catalogo accion-eliminar"
                                    aria-label={
                                      "Eliminar categoría " +
                                      categoria.nombre_categoria
                                    }
                                    onClick={() =>
                                      abrir({
                                        ...datosCategoria,
                                        modo: "eliminar",
                                      })
                                    }
                                  >
                                    Eliminar
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="vacio-categorias">
                        No hay categorías que mostrar en esta sección.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <ul className="lista-etiquetas">
              {etiquetasVisibles.map((etiqueta) => {
                const datos = {
                  tipo: "etiqueta" as const,
                  id: etiqueta.id_etiqueta,
                  nombre: etiqueta.nombre_etiqueta,
                  activo: etiqueta.activo,
                };
                return (
                  <li key={etiqueta.id_etiqueta}>
                    <span className="nombre-etiqueta">
                      {etiqueta.nombre_etiqueta}
                    </span>
                    <div className="acciones-registro">
                      <EstadoRegistro activo={etiqueta.activo} />
                      <button
                        className="accion-catalogo"
                        aria-label={
                          "Editar etiqueta " + etiqueta.nombre_etiqueta
                        }
                        onClick={() => abrir({ ...datos, modo: "editar" })}
                      >
                        Editar
                      </button>
                      <button
                        className="accion-catalogo"
                        aria-label={
                          (etiqueta.activo ? "Desactivar" : "Reactivar") +
                          " etiqueta " +
                          etiqueta.nombre_etiqueta
                        }
                        onClick={() => abrir({ ...datos, modo: "estado" })}
                      >
                        {etiqueta.activo ? "Desactivar" : "Reactivar"}
                      </button>
                      {!etiqueta.activo && (
                        <button
                          className="accion-catalogo accion-eliminar"
                          aria-label={
                            "Eliminar etiqueta " + etiqueta.nombre_etiqueta
                          }
                          onClick={() => abrir({ ...datos, modo: "eliminar" })}
                        >
                          Eliminar
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {(vista === "secciones"
            ? seccionesVisibles.length
            : etiquetasVisibles.length) === 0 && (
            <div className="catalogo-vacio">
              <h2>No hay resultados</h2>
              <p>
                Revisa la búsqueda y el estado seleccionado, o crea un nuevo
                registro.
              </p>
              {(buscar || estado !== "todos") && (
                <button
                  className="boton-secundario"
                  onClick={() => {
                    setBuscar("");
                    setEstado("todos");
                  }}
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          )}
        </>
      )}
      {edicion && (
        <DialogoCatalogo
          cambios={cambios}
          edicion={edicion}
          cerrar={() => setEdicion(null)}
          guardado={guardado}
          eliminado={eliminado}
          accesoRechazado={accesoRechazado}
        />
      )}
    </section>
  );
}
