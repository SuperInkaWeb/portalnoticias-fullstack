export const lugares = ["superior", "lateral", "inferior"] as const;
export type Espacio = (typeof lugares)[number];
export const medidas = {
  superior: "970 × 250",
  lateral: "300 × 600",
  inferior: "970 × 250",
};
export type Modo = {
  ubicacion: Espacio;
  modalidad: "propia" | "adsense" | "desactivada";
  adsense_cliente: string | null;
  adsense_unidad: string | null;
};
export type EscrituraModo =
  | { modalidad: "propia" | "desactivada" }
  | { modalidad: "adsense"; adsense_cliente: string; adsense_unidad: string };
export type Imagen = {
  id: string;
  imagen: string;
  texto_alternativo: string;
  destino_url: string | null;
};
export type Banner = Omit<Imagen, "imagen"> & {
  imagen: string | null;
  nombre_banner: string;
  ubicacion: Espacio;
  inicio_en: string;
  fin_en: string;
  actualizado_en: string;
  activo: boolean;
};
export type Anuncio = {
  ubicacion: Espacio;
  propio: (Imagen & { vigencia_ms: number }) | null;
  adsense: { cliente: string; unidad: string } | null;
};
