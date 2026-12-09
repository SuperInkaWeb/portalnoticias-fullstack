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
  activo: boolean;
  rol: { codigo: string };
  invitacion: null | { estado: string; vence_en: string | null };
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
  const [error, setError] = useState(""),
    [mensaje, setMensaje] = useState(""),
    [ocupado, setOcupado] = useState(false),
    [cargando, setCargando] = useState(true);
  const operacion = useRef<AbortController | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    cambios?.(!!nombre || !!correo);
    return () => cambios?.(false);
  }, [nombre, correo, cambios]);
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
          }),
        c.signal,
      ),
      apiEditorial<{ disponible: boolean; pendientes: string[] }>(
        "usuarios/configuracion-alta",
        c.signal,
      ),
    ])
      .then(([d, cfg]) => {
        if (c.signal.aborted) return;
        setDatos(d);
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
  }, [pagina, consulta, revision, actividad, fallo]);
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
  return (
    <section className="usuarios-panel" aria-labelledby="titulo-usuarios">
      <div className="cabecera-usuarios">
        <div>
          <span className="etiqueta">Administración del personal</span>
          <h1 id="titulo-usuarios">Usuarios</h1>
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
      <form
        className="tarjeta-alta"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar();
        }}
      >
        <h2>Invitar persona</h2>
        <p>
          Recibirá un correo de Auth0 para establecer su contraseña. Tendrá 24
          horas para completar la invitación y entrar al portal. Las cuentas de
          Google existentes conservan su acceso.
        </p>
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
          <button type="submit" disabled={!config?.disponible}>
            {ocupado ? "Procesando…" : "Enviar invitación"}
          </button>
        </fieldset>
      </form>
      <form
        className="buscar-usuarios"
        onSubmit={(e) => {
          e.preventDefault();
          setConsulta(buscar.trim());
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
        <button type="submit" className="boton-secundario" disabled={ocupado}>
          Buscar
        </button>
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
                    <th>Persona</th>
                    <th>Perfil</th>
                    <th>Acceso</th>
                    <th>Acción</th>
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
                      <td>{perfiles[u.rol.codigo] ?? u.rol.codigo}</td>
                      <td>{estado(u)}</td>
                      <td>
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
    </section>
  );
}
