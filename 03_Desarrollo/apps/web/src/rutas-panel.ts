import type { Rol } from "./sesion";

const id = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const rutasPorRol: Record<Rol, RegExp> = {
  editor: new RegExp(
    `^#(?:mis-temas|nueva-noticia|biblioteca|papelera(?:/${id})?|noticia/${id}|vista-previa/${id})$`,
    "i",
  ),
  supervisor: new RegExp(`^#revision(?:/${id})?$`, "i"),
  superadmin: new RegExp(
    `^#(?:configuracion|catalogos|usuarios|almacenamiento|publicidad|publicaciones|papelera-publicaciones|revision(?:/${id})?)$`,
    "i",
  ),
};

export function comprobarRutaPanel(ruta: string, rol: Rol) {
  if (["", "#", "#personal", "#inicio"].includes(ruta)) return "inicio";
  if (["#solicitudes", "#notificaciones", "#mi-perfil"].includes(ruta)) return "permitida";
  if (rutasPorRol[rol].test(ruta)) return "permitida";
  if (Object.values(rutasPorRol).some((patron) => patron.test(ruta)))
    return "denegada";
  return "inexistente";
}
