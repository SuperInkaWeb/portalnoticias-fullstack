import { useEffect, useId, useRef, useState } from "react";

type Persona = {
  id_usuario: string;
  nombre_usuario: string;
  correo: string | null;
  id_supervisor?: string | null;
  supervisor_asignado?: { nombre_usuario: string } | null;
  rol: { codigo: string };
  activo: boolean;
  invitacion?: null | {
    estado: string;
    cancelacion_pendiente?: boolean;
    recuperacion_previa?: boolean;
  };
};
export function ModificarUsuario({
  usuario,
  supervisores,
  ocupado,
  error,
  estado,
  perfil,
  pendiente,
  cerrar,
  guardar,
  operar,
}: {
  usuario: Persona;
  supervisores: { id_usuario: string; nombre_usuario: string }[];
  ocupado: boolean;
  error: string;
  estado: string;
  perfil: string;
  pendiente: (valor: boolean) => void;
  cerrar: () => void;
  guardar: (rol: "editor" | "supervisor", id?: string) => void;
  operar: (ruta: string, metodo: string, datos?: unknown) => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  const [supervisor, setSupervisor] = useState(usuario.id_supervisor ?? "");
  const [rolNuevo, setRolNuevo] = useState(usuario.rol.codigo);
  const [nombre, setNombre] = useState(usuario.nombre_usuario);
  const [correo, setCorreo] = useState(usuario.correo ?? "");
  const [recuperacion, setRecuperacion] = useState(false);
  const [referencia, setReferencia] = useState("");
  const [comprobada, setComprobada] = useState(false);
  const [eliminar, setEliminar] = useState<"externa" | "local" | null>(null);
  const [confirmacion, setConfirmacion] = useState("");
  const textoConfirmacion = eliminar === "local" ? "ELIMINAR SOLO EN SUPERINKA" : "ELIMINAR INVITACIÓN";
  const invitacionPendiente =
    !!usuario.invitacion &&
    !["activada", "cancelada"].includes(usuario.invitacion.estado);
  const datosPendientesEditables =
    invitacionPendiente && !usuario.invitacion?.recuperacion_previa;
  const cuentaActivada =
    !usuario.invitacion || usuario.invitacion.estado === "activada";
  const datosModificados =
    nombre !== usuario.nombre_usuario || correo !== (usuario.correo ?? "");
  const modificable = ["editor", "supervisor"].includes(usuario.rol.codigo);
  const modificado =
    rolNuevo !== usuario.rol.codigo ||
    (rolNuevo === "editor" && supervisor !== (usuario.id_supervisor ?? "")) ||
    (invitacionPendiente && datosModificados);
  useEffect(() => {
    pendiente(modificado);
    return () => pendiente(false);
  }, [modificado, pendiente]);
  useEffect(() => {
    const origen = document.activeElement;
    const d = dialogo.current;
    d?.showModal();
    return () => {
      d?.close();
      if (origen instanceof HTMLElement && origen.isConnected)
        origen.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={dialogo}
      className="dialogo-catalogo modificar-usuario"
      aria-labelledby={titulo}
      onCancel={(e) => {
        e.preventDefault();
        if (!ocupado) cerrar();
      }}
    >
      <div className="encabezado-dialogo">
        <h2 id={titulo}>Modificar usuario</h2>
        <button
          type="button"
          className="cerrar-dialogo"
          aria-label="Cerrar modificación"
          disabled={ocupado}
          onClick={cerrar}
        >
          ×
        </button>
      </div>
      <div className="cuerpo-modificar-usuario">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (
            !ocupado &&
            modificable &&
            modificado &&
            (invitacionPendiente || rolNuevo === "supervisor" || supervisor)
          )
            if (
              invitacionPendiente &&
              rolNuevo === usuario.rol.codigo &&
              (datosModificados || !supervisor)
            )
              operar("invitacion", "PATCH", {
                nombre_usuario: nombre,
                correo,
                ...(rolNuevo === "editor"
                  ? { id_supervisor: supervisor || null }
                  : {}),
              });
            else
              guardar(
                rolNuevo as "editor" | "supervisor",
                rolNuevo === "editor" ? supervisor : undefined,
              );
        }}
      >
        <div className="datos-persona">
          <label>
            Nombre y apellido
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              required
              maxLength={120}
              readOnly={
                !datosPendientesEditables || rolNuevo !== usuario.rol.codigo
              }
            />
          </label>
          <label>
            Correo electrónico
            <input
              type={invitacionPendiente ? "email" : "text"}
              value={
                invitacionPendiente
                  ? correo
                  : (usuario.correo ?? "Sin correo registrado")
              }
              onChange={(e) => setCorreo(e.target.value)}
              required={invitacionPendiente}
              maxLength={254}
              readOnly={
                !datosPendientesEditables || rolNuevo !== usuario.rol.codigo
              }
            />
          </label>
          {modificable && (
            <label>
              Perfil
              <select
                aria-label="Perfil del usuario"
                value={rolNuevo}
                disabled={ocupado || datosModificados}
                onChange={(e) => setRolNuevo(e.target.value)}
              >
                <option value="editor">Editor</option>
                <option value="supervisor">Supervisor</option>
              </select>
            </label>
          )}
          <dl>
            {!modificable && (
              <div>
                <dt>Perfil</dt>
                <dd>{perfil}</dd>
              </div>
            )}
            <div>
              <dt>Acceso</dt>
              <dd>{estado}</dd>
            </div>
          </dl>
        </div>
        {rolNuevo === "editor" ? (
          <label>
            Supervisor asignado
            <select
              aria-label="Supervisor asignado"
              value={supervisor}
              disabled={ocupado}
              onChange={(e) => setSupervisor(e.target.value)}
            >
              <option value="" disabled>
                Selecciona un Supervisor
              </option>
              {usuario.id_supervisor &&
                !supervisores.some(
                  (s) => s.id_usuario === usuario.id_supervisor,
                ) && (
                  <option value={usuario.id_supervisor}>
                    {usuario.supervisor_asignado?.nombre_usuario ??
                      "Supervisor inactivo"}{" "}
                    (inactivo)
                  </option>
                )}
              {supervisores.map((s) => (
                <option key={s.id_usuario} value={s.id_usuario}>
                  {s.nombre_usuario}
                </option>
              ))}
            </select>
            <small>
              Guardar traslada el acceso a sus noticias al Supervisor
              seleccionado. Las decisiones anteriores conservan su autor.
            </small>
          </label>
        ) : (
          <p>
            La asignación de Supervisor corresponde únicamente a cuentas Editor.
          </p>
        )}
        {error && (
          <p role="alert" className="mensaje mensaje-denegada">
            {error}
          </p>
        )}
        {invitacionPendiente && (
          <p>
            Al cambiar el correo, se revoca el acceso anterior y se envía una
            nueva invitación al nuevo correo.
          </p>
        )}
        <div className="pie-dialogo">
          <button
            type="button"
            className="boton-secundario"
            disabled={ocupado}
            onClick={cerrar}
          >
            Cancelar
          </button>
          <button
            className="boton-principal"
            disabled={
              ocupado ||
              !modificable ||
              !modificado ||
              (rolNuevo === "editor" &&
                !supervisor &&
                (!invitacionPendiente || rolNuevo !== usuario.rol.codigo))
            }
          >
            {ocupado ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
      {(cuentaActivada ||
        (usuario.invitacion?.estado === "cancelada" &&
          usuario.invitacion.recuperacion_previa)) && (
        <div className="mensaje">
          <button
            type="button"
            className="boton-secundario"
            disabled={ocupado}
            onClick={() => setRecuperacion((v) => !v)}
          >
            Recuperar o cambiar correo
          </button>
          {recuperacion && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                operar("recuperar-correo", "POST", {
                  correo,
                  identidad_comprobada: comprobada,
                  referencia,
                });
              }}
            >
              <p>
                Verifica la identidad por un canal autorizado antes de
                continuar. El acceso anterior se revocará y el nuevo correo
                deberá verificarse en Auth0.
              </p>
              <label>
                Nuevo correo electrónico
                <input
                  type="email"
                  required
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  maxLength={254}
                />
              </label>
              <label>
                Referencia de comprobación
                <input
                  required
                  maxLength={200}
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                />
              </label>
              <label className="confirmacion-identidad">
                <input
                  type="checkbox"
                  checked={comprobada}
                  onChange={(e) => setComprobada(e.target.checked)}
                />{" "}
                Confirmo que he comprobado la identidad del titular.
              </label>
              <button
                className="boton-principal"
                disabled={
                  ocupado ||
                  !comprobada ||
                  !referencia.trim() ||
                  correo === usuario.correo
                }
              >
                Enviar nueva invitación
              </button>
            </form>
          )}
          {cuentaActivada && (
            <button
              type="button"
              className="boton-secundario"
              disabled={ocupado}
              onClick={() => {
                if (
                  window.confirm(
                    usuario.activo
                      ? "¿Desactivar y revocar las sesiones de esta cuenta?"
                      : "¿Activar el acceso de esta cuenta?",
                  )
                )
                  operar(usuario.activo ? "desactivar" : "activar", "PATCH");
              }}
            >
              {usuario.activo ? "Desactivar acceso" : "Activar acceso"}
            </button>
          )}
        </div>
      )}
      {usuario.invitacion?.estado === "cancelada" && !usuario.invitacion.cancelacion_pendiente && !usuario.invitacion.recuperacion_previa && (
        <section className="accion-destructiva">
          <div className="acciones-manifiesto">
            <button type="button" className="boton-secundario" disabled={ocupado} onClick={() => { setEliminar("externa"); setConfirmacion(""); }}>Eliminar invitación y cuenta de Auth0</button>
            <button type="button" className="boton-secundario" disabled={ocupado} onClick={() => { setEliminar("local"); setConfirmacion(""); }}>Eliminar solo en SUPERINKA</button>
          </div>
          {eliminar && <div>
            {eliminar === "local" ? <>
              <p><strong>Se libera el correo en SUPERINKA; su cuenta de Auth0 no cambia.</strong></p>
              <p>Se elimina únicamente la invitación local cancelada, si cumple las condiciones de seguridad. Un correo que ya exista en Auth0 seguirá sujeto a la validación de una futura alta.</p>
              <p>Si algún intento de alta quedó sin resultado comprobado, se requiere conciliación manual antes de eliminar.</p>
            </> : <p>Elimina definitivamente la invitación cancelada y las identidades propias elegibles en Auth0. Solo se permite en cuentas sin activación ni actividad previa.</p>}
            <label>Escribe {textoConfirmacion} para confirmar
              <input value={confirmacion} onChange={e => setConfirmacion(e.target.value)} disabled={ocupado} />
            </label>
            <div className="pie-dialogo">
              <button type="button" className="boton-secundario" onClick={() => { setEliminar(null); setConfirmacion(""); }} disabled={ocupado}>Cancelar</button>
              <button type="button" className="boton-principal boton-peligro" disabled={ocupado || confirmacion !== textoConfirmacion} onClick={() => operar(eliminar === "local" ? "invitacion-local" : "invitacion", "DELETE", { confirmacion })}>{eliminar === "local" ? "Confirmar eliminación local" : "Eliminar definitivamente"}</button>
            </div>
          </div>}
        </section>
      )}
      {(invitacionPendiente || usuario.invitacion?.cancelacion_pendiente) && (
        <button
          type="button"
          className="boton-secundario"
          disabled={ocupado}
          onClick={() => {
            if (
              window.confirm(
                "¿Cancelar la invitación y revocar el acceso anterior?",
              )
            )
              operar("cancelar-invitacion", "POST");
          }}
        >
          Cancelar invitación
        </button>
      )}
      </div>
    </dialog>
  );
}
