export const PERMISOS_POR_ROL = {
  editor: [
    'solicitar_datos_personales',
    'consultar_multimedia',
    'editar_noticias_propias',
    'enviar_a_revision',
    'solicitar_cambios',
    'enviar_a_papelera',
  ],
  supervisor: [
    'solicitar_datos_personales',
    'resolver_revision',
    'resolver_solicitudes',
    'despublicar',
    'consultar_multimedia',
  ],
  superadmin: [
    'gestionar_publicaciones',
    'resolver_solicitudes',
    'resolver_revision',
    'despublicar',
    'consultar_multimedia',
    'gestionar_usuarios',
    'gestionar_catalogos',
    'gestionar_publicidad',
    'gestionar_configuracion',
  ],
} as const;

type Rol = keyof typeof PERMISOS_POR_ROL;
export type Permiso = (typeof PERMISOS_POR_ROL)[Rol][number];

export function permisosDelRol(rol: string): readonly Permiso[] {
  return Object.hasOwn(PERMISOS_POR_ROL, rol)
    ? PERMISOS_POR_ROL[rol as Rol]
    : [];
}

export const CLAVE_PERMISO = 'permiso_portal';
