import { useEffect, useState } from "react";
import type { Rol } from "../sesion";
import { apiEditorial, esErrorAcceso, mensajeError } from "../editorial/api-editorial";
import { SolicitudDatos } from "./SolicitudesDatos";
import "./usuarios.css";

type Datos = { nombre_usuario: string; correo: string | null; activo: boolean; rol: { codigo: Rol } };

export function MiPerfil({ rol, actividad, accesoRechazado }: {
  rol: Rol; actividad: () => void; accesoRechazado: () => void;
}) {
  const [datos, setDatos] = useState<Datos>();
  const [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    apiEditorial<Datos>("usuarios/mi-perfil", c.signal).then(r => {
      if (!c.signal.aborted) setDatos(r);
    }).catch(e => {
      if (!c.signal.aborted) {
        if (esErrorAcceso(e)) accesoRechazado();
        else setError(mensajeError(e));
      }
    });
    return () => c.abort();
  }, [accesoRechazado]);
  return <section className="usuarios-panel mi-perfil">
    <h1>Mi perfil</h1>
    <p>Consulta tu identidad y acceso al portal.</p>
    {error && <p role="alert" className="mensaje mensaje-denegada">{error}</p>}
    {datos ? <dl className="tarjeta-alta datos-perfil">
      <div><dt>Nombre y apellido</dt><dd>{datos.nombre_usuario}</dd></div>
      <div><dt>Correo electrónico</dt><dd>{datos.correo ?? "Sin correo registrado"}</dd></div>
      <div><dt>Perfil</dt><dd>{{ editor: "Editor", supervisor: "Supervisor", superadmin: "Superadministrador" }[datos.rol.codigo]}</dd></div>
      <div><dt>Acceso</dt><dd>{datos.activo ? "Activo" : "Desactivado"}</dd></div>
    </dl> : !error && <p role="status">Consultando perfil…</p>}
    {rol !== "superadmin" && <SolicitudDatos supervisor={false} actividad={actividad} accesoRechazado={accesoRechazado} />}
    {rol === "supervisor" && <SolicitudDatos supervisor actividad={actividad} accesoRechazado={accesoRechazado} />}
    <section className="tarjeta-alta"><h2>Contraseña y acceso</h2><p>Para recuperar tu contraseña, utiliza «¿Olvidaste tu contraseña?» en el inicio de sesión de Auth0.</p></section>
  </section>;
}
