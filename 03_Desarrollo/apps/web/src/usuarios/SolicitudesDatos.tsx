import { useState } from "react";
import {
  apiEditorial,
  esErrorAcceso,
  mensajeError,
} from "../editorial/api-editorial";

type Solicitud = {
  id: string;
  usuario: string;
  nombre_usuario: string;
  tipo: "nombre" | "correo";
  valor: string;
};
type Persona = { id_usuario: string; nombre_usuario: string };
export function SolicitudDatos({
  supervisor,
  actividad,
  accesoRechazado,
}: {
  supervisor: boolean;
  actividad: () => void;
  accesoRechazado: () => void;
}) {
  const [equipo, setEquipo] = useState<Persona[]>([]),
    [usuario, setUsuario] = useState("");
  const [tipo, setTipo] = useState("nombre"),
    [valor, setValor] = useState("");
  const [mensaje, setMensaje] = useState(""),
    [error, setError] = useState(""),
    [ocupado, setOcupado] = useState(false);
  async function consultarEquipo() {
    if (!supervisor) return;
    try {
      const r = await apiEditorial<Persona[]>(
        "usuarios/solicitudes-datos/equipo",
        new AbortController().signal,
      );
      setEquipo(Array.isArray(r) ? r : []);
    } catch (e) {
      if (esErrorAcceso(e)) accesoRechazado();
      else setError(mensajeError(e));
    }
  }
  async function enviar() {
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      const r = await apiEditorial<{ mensaje: string }>(
        "usuarios/solicitudes-datos",
        new AbortController().signal,
        "POST",
        { tipo, valor, ...(usuario ? { id_usuario: usuario } : {}) },
      );
      setMensaje(r.mensaje);
      setValor("");
      actividad();
    } catch (e) {
      if (esErrorAcceso(e)) accesoRechazado();
      else setError(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <details
      className="tarjeta-alta"
      onToggle={(e) => {
        if (e.currentTarget.open) void consultarEquipo();
      }}
    >
      <summary>
        <strong>{supervisor ? "Canalizar solicitud del equipo" : "Solicitar actualización de mis datos"}</strong>
      </summary>
      <p>
        La recuperación de contraseña se realiza en Auth0 mediante «¿Olvidaste
        tu contraseña?». El Superadministrador verifica los cambios de correo y
        atiende las solicitudes.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void enviar();
        }}
      >
        {supervisor && (
          <label>
            Persona
            <select
              required
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
            >
              <option value="">Selecciona una persona del equipo</option>
              {equipo.map((p) => (
                <option key={p.id_usuario} value={p.id_usuario}>
                  {p.nombre_usuario}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Dato solicitado
          <select
            value={tipo}
            onChange={(e) => {
              setTipo(e.target.value);
              setValor("");
            }}
          >
            <option value="nombre">Nombre</option>
            <option value="correo">Correo</option>
          </select>
        </label>
        <label>
          Nuevo {tipo === "nombre" ? "nombre" : "correo"}
          <input
            required
            type={tipo === "correo" ? "email" : "text"}
            maxLength={tipo === "correo" ? 254 : 120}
            value={valor}
            onChange={(e) => setValor(e.target.value)}
          />
        </label>
        <button className="boton-principal" disabled={ocupado || !valor.trim()}>
          Enviar solicitud
        </button>
      </form>
      {mensaje && <p role="status">{mensaje}</p>}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
export function SolicitudesDatosAdmin({
  actividad,
  accesoRechazado,
  completar,
}: {
  actividad: () => void;
  accesoRechazado: () => void;
  completar: () => void;
}) {
  const [datos, setDatos] = useState<Solicitud[]>([]),
    [error, setError] = useState(""),
    [mensaje, setMensaje] = useState(""),
    [ocupado, setOcupado] = useState(false);
  async function actualizar() {
    try {
      const r = await apiEditorial<Solicitud[]>(
        "usuarios/solicitudes-datos",
        new AbortController().signal,
      );
      setDatos(Array.isArray(r) ? r : []);
    } catch (e) {
      if (esErrorAcceso(e)) accesoRechazado();
      else setError(mensajeError(e));
    }
  }
  async function resolver(id: string, aprobar: boolean) {
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      const r = await apiEditorial<{ mensaje: string }>(
        "usuarios/solicitudes-datos/" + id + "/resolver",
        new AbortController().signal,
        "POST",
        { aprobar },
      );
      setMensaje(r.mensaje);
      actividad();
      completar();
      await actualizar();
    } catch (e) {
      if (esErrorAcceso(e)) accesoRechazado();
      else setError(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <details
      className="tarjeta-alta"
      onToggle={(e) => {
        if (e.currentTarget.open) void actualizar();
      }}
    >
      <summary>
        <strong>Solicitudes de actualización de datos</strong>
      </summary>
      <p>
        Comprueba la identidad antes de recuperar un correo desde Modificar
        usuario. Una solicitud de correo se considera atendida cuando el
        destinatario activa el nuevo acceso.
      </p>
      {error && <p role="alert">{error}</p>}
      {mensaje && <p role="status">{mensaje}</p>}
      {datos.length ? (
        datos.map((s) => (
          <div className="mensaje" key={s.id}>
            <strong>{s.nombre_usuario}</strong>
            <p>
              {s.tipo === "nombre" ? "Nombre" : "Correo"} solicitado: {s.valor}
            </p>
            <button
              className="boton-secundario"
              disabled={ocupado}
              onClick={() => void resolver(s.id, false)}
            >
              Rechazar
            </button>{" "}
            <button
              className="boton-principal"
              disabled={ocupado}
              onClick={() => void resolver(s.id, true)}
            >
              {s.tipo === "nombre" ? "Aprobar nombre" : "Confirmar atención"}
            </button>
          </div>
        ))
      ) : (
        <p>No hay solicitudes pendientes.</p>
      )}
    </details>
  );
}
