import { IconoAccion } from "../temas/IconoAccion";
import { ModificarUsuario } from "./ModificarUsuario";
import { SolicitudesDatosAdmin } from "./SolicitudesDatos";
import { Ayuda } from "../editorial/Ayuda";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  apiEditorial,
  esErrorAcceso,
  mensajeError,
} from "../editorial/api-editorial";
import "./usuarios.css";

type Usuario = {
  id_usuario: string;
  nombre_usuario: string;
  correo: string | null;
  id_supervisor?: string | null;
  supervisor_asignado?: { nombre_usuario: string } | null;
  activo: boolean;
  rol: { codigo: string };
  invitacion: null | { estado: string; vence_en: string | null; cancelacion_pendiente?: boolean; recuperacion_previa?: boolean };
};
type Listado = {
  pagina: number;
  total: number;
  total_paginas: number;
  elementos: Usuario[];
};
const perfiles: Record<string, string> = {
  editor: "Editor",
  supervisor: "Supervisor",
  superadmin: "Superadministrador",
};
function estado(u: Usuario) {
  const i = u.invitacion;
  if (i?.estado === "enviada")
    return i.vence_en && new Date(i.vence_en) < new Date()
      ? "Invitación vencida"
      : "Invitación enviada";
  if (i && i.estado !== "activada")
    return (
      (
        {
          pendiente: "Pendiente de envío",
          preparando: "Preparando invitación",
          error: "Envío no completado",
          cancelada: "Invitación cancelada",
        } as Record<string, string>
      )[i.estado] ?? "Pendiente"
    );
  return u.activo ? "Activa" : "Desactivada";
}
export function Usuarios({
  actividad,
  accesoRechazado,
  cambios,
}: {
  actividad: () => void;
  accesoRechazado: () => void;
  cambios?: (v: boolean) => void;
}) {
  const [datos, setDatos] = useState<Listado>();
  const [edicion, setEdicion] = useState<Usuario | null>(null);
  const [asignacionPendiente, setAsignacionPendiente] = useState(false);
  const [supervisores, setSupervisores] = useState<
    { id_usuario: string; nombre_usuario: string }[]
  >([]);
  const [config, setConfig] = useState<{
    disponible: boolean;
    pendientes: string[];
  }>();
  const [nombre, setNombre] = useState(""),
    [correo, setCorreo] = useState(""),
    [rol, setRol] = useState("editor");
  const [buscar, setBuscar] = useState(""),
    [consulta, setConsulta] = useState(""),
    [pagina, setPagina] = useState(1);
  const [perfilFiltro, setPerfilFiltro] = useState("");
  const [accesoFiltro, setAccesoFiltro] = useState("");
  const [filtros, setFiltros] = useState({ perfil: "", acceso: "" });
  const [error, setError] = useState(""),
    [mensaje, setMensaje] = useState(""),
    [ocupado, setOcupado] = useState(false),
    [cargando, setCargando] = useState(true);
  const operacion = useRef<AbortController | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    cambios?.(!!nombre || !!correo || asignacionPendiente);
    return () => cambios?.(false);
  }, [nombre, correo, asignacionPendiente, cambios]);
  useEffect(() => () => operacion.current?.abort(), []);
  const fallo = useCallback(
    (e: unknown) => {
      if (esErrorAcceso(e)) accesoRechazado();
      else setError(mensajeError(e));
    },
    [accesoRechazado],
  );
  useEffect(() => {
    const c = new AbortController();
    setCargando(true);
    void Promise.all([
      apiEditorial<Listado>(
        "usuarios?" +
          new URLSearchParams({
            pagina: String(pagina),
            limite: "10",
            buscar: consulta,
            ...(filtros.perfil ? { perfil: filtros.perfil } : {}),
            ...(filtros.acceso ? { acceso: filtros.acceso } : {}),
          }),
        c.signal,
      ),
      apiEditorial<{ id_usuario: string; nombre_usuario: string }[]>(
        "usuarios/supervisores",
        c.signal,
      ),
      apiEditorial<{ disponible: boolean; pendientes: string[] }>(
        "usuarios/configuracion-alta",
        c.signal,
      ),
    ])
      .then(([d, responsables, cfg]) => {
        if (c.signal.aborted) return;
        setDatos(d);
        setSupervisores(responsables);
        setConfig(cfg);
        actividad();
      })
      .catch((e) => {
        if (!c.signal.aborted) fallo(e);
      })
      .finally(() => {
        if (!c.signal.aborted) setCargando(false);
      });
    return () => c.abort();
  }, [pagina, consulta, filtros, revision, actividad, fallo]);
  async function enviar(id?: string) {
    if (operacion.current) return;
    const c = new AbortController();
    operacion.current = c;
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      const r = await apiEditorial<{ mensaje: string }>(
        id
          ? "usuarios/" + id + "/reenviar-invitacion"
          : "usuarios/invitaciones",
        c.signal,
        "POST",
        id ? undefined : { nombre_usuario: nombre, correo, rol },
      );
      if (c.signal.aborted) return;
      setMensaje(r.mensaje);
      actividad();
      if (!id) {
        setNombre("");
        setCorreo("");
        setRol("editor");
      }
    } catch (e) {
      if (!c.signal.aborted) fallo(e);
    } finally {
      if (!c.signal.aborted) {
        setOcupado(false);
        setRevision((v) => v + 1);
      }
      operacion.current = null;
    }
  }
  async function asignar(
    u: Usuario,
    rolNuevo: "editor" | "supervisor",
    id?: string,
  ) {
    if ((rolNuevo === "editor" && !id) || ocupado) return;
    setOcupado(true);
    setError("");
    const c = new AbortController();
    operacion.current = c;
    try {
      await apiEditorial(
        "usuarios/" + u.id_usuario + "/perfil",
        c.signal,
        "PATCH",
        {
          rol: rolNuevo,
          ...(rolNuevo === "editor" ? { id_supervisor: id } : {}),
        },
      );
      setMensaje(
        "Perfil y Supervisor actualizados. Si cambió el perfil, la persona debe iniciar sesión nuevamente.",
      );
      setRevision((v) => v + 1);
      setEdicion(null);
      setAsignacionPendiente(false);
    } catch (e) {
      if (!c.signal.aborted) fallo(e);
    } finally {
      operacion.current = null;
      if (!c.signal.aborted) setOcupado(false);
    }
  }
  async function operarCuenta(u: Usuario, ruta: string, metodo: string, datos?: unknown) {
    if (operacion.current) return;
    const c = new AbortController(); operacion.current = c; setOcupado(true); setError(''); setMensaje('');
    try {
      const r = await apiEditorial<{ mensaje?: string }>('usuarios/' + u.id_usuario + '/' + ruta, c.signal, metodo, datos);
      if (!c.signal.aborted) { setMensaje(r.mensaje ?? 'Acceso actualizado.'); actividad(); }
    } catch(e) { if (!c.signal.aborted) fallo(e); }
    finally { operacion.current = null; if (!c.signal.aborted) { setOcupado(false); setEdicion(null); setAsignacionPendiente(false); setRevision(v => v + 1); } }
  }
  return (
    <section className="usuarios-panel" aria-labelledby="titulo-usuarios">
      <div className="cabecera-usuarios">
        <div>
          <span className="etiqueta">Administración del personal</span>
          <div className="titulo-con-ayuda">
            <h1 id="titulo-usuarios">Usuarios</h1>
            <Ayuda nombre="Acceso y estados del personal">
              <p>
                Como Superadministrador puedes consultar y gestionar las cuentas del personal. El perfil Editor prepara y envía noticias. El Supervisor revisa
                los envíos y autoriza su publicación. Auth0 comprueba la
                identidad y el permiso de entrada; el portal aplica el perfil
                interno.
              </p>
              <p>
                Invitación enviada significa que la persona aún debe establecer
                su contraseña y completar el acceso dentro de las 24 horas. Si
                vence o el envío no se completa, utiliza Reintentar envío cuando
                esté disponible.
              </p>
              <p>
                Activa indica que la cuenta interna está habilitada. También se
                necesita autorización en Auth0. Desactivada impide utilizar el
                panel.
              </p>
              <p>
                En Modificar puedes consultar los datos y asignar el Supervisor cuando corresponda. Cada Editor tiene un solo Supervisor. Cambiarlo traslada el
                acceso a sus noticias al nuevo responsable, sin cambiar las
                decisiones ya registradas. La búsqueda consulta nombres y
                correos. Las cuentas de Google ya vinculadas conservan su
                acceso.
              </p>
            </Ayuda>
          </div>
          <p>Invita al equipo y consulta el estado de su acceso.</p>
        </div>
        <button
          type="button"
          className="boton-secundario"
          disabled={ocupado || cargando}
          onClick={() => {
            setError("");
            setRevision((v) => v + 1);
          }}
        >
          Actualizar
        </button>
      </div>
      {error && (
        <p role="alert" className="mensaje mensaje-denegada">
          {error}
        </p>
      )}
      {mensaje && (
        <p role="status" className="mensaje">
          {mensaje}
        </p>
      )}
      {config && !config.disponible && (
        <div className="mensaje" role="status">
          <strong>El envío de invitaciones aún no está configurado.</strong>
          <p>
            Puedes consultar al personal. Antes de invitar, completar la
            conexión administrativa de Auth0 en el servidor.
          </p>
        </div>
      )}
      <SolicitudesDatosAdmin actividad={actividad} accesoRechazado={accesoRechazado} completar={() => setRevision(v => v + 1)} />
      <form
        className="tarjeta-alta"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar();
        }}
      >
        <div className="titulo-con-ayuda">
          <h2>Invitar persona</h2>
          <Ayuda nombre="Cómo funciona la invitación">
            <p>
              La persona recibirá un correo de Auth0 para establecer su
              contraseña. Tendrá 24 horas para completar la invitación y entrar
              al portal.
            </p>
            <p>
              Selecciona Editor para preparar noticias o Supervisor para
              revisarlas. No se solicitan ni se muestran contraseñas en este
              formulario. Las cuentas de Google existentes conservan su acceso.
            </p>
          </Ayuda>
        </div>
        <fieldset disabled={ocupado}>
          <div className="campos-alta">
            <label>
              Nombre y apellido
              <input
                required
                maxLength={120}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                autoComplete="name"
              />
            </label>
            <label>
              Correo electrónico
              <input
                type="email"
                required
                maxLength={254}
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                autoComplete="email"
              />
            </label>
            <label>
              Perfil
              <select value={rol} onChange={(e) => setRol(e.target.value)}>
                <option value="editor">Editor</option>
                <option value="supervisor">Supervisor</option>
              </select>
            </label>
          </div>
          <p className="ayuda-alta">
            Editor: prepara noticias. Supervisor: revisa y autoriza su
            publicación. No se solicitan ni se muestran contraseñas aquí.
          </p>
          <button
            type="submit"
            className="boton-principal"
            disabled={!config?.disponible}
          >
            {ocupado ? "Procesando…" : "Enviar invitación"}
          </button>
        </fieldset>
      </form>
      <form
        className="buscar-usuarios"
        onSubmit={(e) => {
          e.preventDefault();
          setConsulta(buscar.trim());
          setFiltros({ perfil: perfilFiltro, acceso: accesoFiltro });
          setPagina(1);
        }}
      >
        <label>
          Buscar personal
          <input
            value={buscar}
            maxLength={120}
            onChange={(e) => setBuscar(e.target.value)}
            placeholder="Nombre o correo"
          />
        </label>
        <label>Filtrar por perfil
          <select value={perfilFiltro} onChange={e => setPerfilFiltro(e.target.value)}>
            <option value="">Todos los perfiles</option>
            {Object.entries(perfiles).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
          </select>
        </label>
        <label>Estado de acceso
          <select value={accesoFiltro} onChange={e => setAccesoFiltro(e.target.value)}>
            <option value="">Todos los estados</option>
            <option value="activos">Activas</option><option value="desactivados">Desactivadas</option>
            <option value="pendientes">Invitaciones pendientes</option><option value="vencidas">Invitaciones vencidas</option>
            <option value="fallidas">Envíos fallidos</option><option value="canceladas">Invitaciones canceladas</option>
          </select>
        </label>
        <button type="submit" className="boton-secundario" disabled={ocupado}>
          Buscar
        </button>
        <button type="button" className="boton-secundario" onClick={() => {
          setBuscar(""); setConsulta(""); setPerfilFiltro(""); setAccesoFiltro("");
          setFiltros({ perfil: "", acceso: "" }); setPagina(1);
        }}>Limpiar filtros</button>
      </form>
      {cargando ? (
        <p role="status">Cargando personal…</p>
      ) : (
        datos && (
          <>
            <p>{datos.total} personas encontradas</p>
            <div className="tabla-usuarios">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Persona</th>
                    <th scope="col">Perfil</th>
                    <th scope="col">Acceso</th>
                    <th scope="col">Supervisor asignado</th>
                    <th scope="col">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {datos.elementos.map((u) => (
                    <tr key={u.id_usuario}>
                      <td>
                        <strong>{u.nombre_usuario}</strong>
                        <br />
                        {u.correo ?? "Sin correo registrado"}
                      </td>
                      <td data-label="Perfil">{perfiles[u.rol.codigo] ?? u.rol.codigo}</td>
                      <td data-label="Acceso"><span className="estado-usuario">{estado(u)}</span></td>
                      <td data-label="Supervisor asignado">
                        {u.rol.codigo === "editor"
                          ? (u.supervisor_asignado?.nombre_usuario ??
                            "Sin asignar")
                          : "—"}
                      </td>
                      <td data-label="Acción">
                        <div className="acciones-usuario acciones-registro-tema">
                          <button
                            type="button"
                            className="accion-tabla"
                            disabled={ocupado}
                            onClick={() => {
                              setError("");
                              setEdicion(u);
                            }}
                          >
                            <IconoAccion tipo="editar" /> Modificar
                          </button>
                          {u.invitacion &&
                            !["activada", "cancelada"].includes(
                              u.invitacion.estado,
                            ) && (
                              <button
                                className="boton-secundario"
                                type="button"
                                disabled={ocupado || !config?.disponible}
                                onClick={() => void enviar(u.id_usuario)}
                              >
                                {u.invitacion.estado === "error"
                                  ? "Reintentar envío"
                                  : "Reenviar invitación"}
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!datos.total && (
              <p>No hay personas que coincidan con la búsqueda.</p>
            )}
            <nav aria-label="Páginas de usuarios" className="paginas-usuarios">
              <button
                type="button"
                className="boton-secundario"
                disabled={pagina <= 1 || ocupado}
                onClick={() => setPagina((p) => p - 1)}
              >
                Anterior
              </button>
              <span>
                Página {pagina} de {Math.max(1, datos.total_paginas)}
              </span>
              <button
                type="button"
                className="boton-secundario"
                disabled={pagina >= datos.total_paginas || ocupado}
                onClick={() => setPagina((p) => p + 1)}
              >
                Siguiente
              </button>
            </nav>
          </>
        )
      )}
      {edicion && (
        <ModificarUsuario
          key={edicion.id_usuario}
          usuario={edicion}
          supervisores={supervisores}
          ocupado={ocupado}
          error={error}
          estado={estado(edicion)}
          perfil={perfiles[edicion.rol.codigo] ?? edicion.rol.codigo}
          pendiente={setAsignacionPendiente}
          cerrar={() => {
            setEdicion(null);
            setAsignacionPendiente(false);
            setError("");
          }}
          guardar={(rol, id) => void asignar(edicion, rol, id)}
          operar={(ruta, metodo, datos) => void operarCuenta(edicion, ruta, metodo, datos)}
        />
      )}
    </section>
  );
}
