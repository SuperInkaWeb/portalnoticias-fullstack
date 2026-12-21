export const iconosSociales = ["facebook", "instagram", "tiktok", "x", "youtube", "linkedin", "generico"] as const;
export type IconoSocial = typeof iconosSociales[number];
export type Configuracion = {
  nombre_portal: string; lema: string | null; logo_url: string | null; favicon_url: string | null;
  descripcion_institucional: string | null; correo_contacto: string | null; telefono_contacto: string | null;
  politica_privacidad: string | null; terminos_condiciones: string | null;
  zona_horaria: string; idioma: string; pais: string;
  enlaces_sociales: { titulo: string; url: string; icono?: IconoSocial }[];
  sugerir_publicidad?: boolean;
};
export const inicial: Configuracion = {
  nombre_portal: 'Portal de Noticias', lema: 'Historias para nuestra comunidad', logo_url: null, favicon_url: null,
  descripcion_institucional: null, correo_contacto: null, telefono_contacto: null, politica_privacidad: null, terminos_condiciones: null,
  zona_horaria: 'America/Lima', idioma: 'es-PE', pais: 'PE', enlaces_sociales: [],
  sugerir_publicidad: false,
};
