export type CamposPropuesta = {
  modalidad_propuesta: "" | "inmediata" | "programada";
  publicacion_propuesta_en: string;
  retiro_propuesto_en: string;
  destacado_propuesto: boolean;
  mostrar_portada_en_tarjeta: boolean;
};
// El formulario usa la hora editorial de Ecuador continental; la API recibe UTC.
export function fechaEcuador(valor: string | null | undefined) {
  if (!valor) return "";
  const fecha = new Date(valor);
  if (!Number.isFinite(fecha.getTime())) return "";
  return new Date(fecha.getTime() - 5 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16);
}
export function fechaUTC(valor: string) {
  if (!valor) return null;
  const fecha = new Date(valor + "-05:00");
  if (!Number.isFinite(fecha.getTime()))
    throw new Error("Revisa la fecha y hora de la propuesta.");
  return fecha.toISOString();
}
export function mostrarFechaEditorial(valor: string | null | undefined) {
  if (!valor) return "Sin fecha";
  const fecha = new Date(valor);
  if (!Number.isFinite(fecha.getTime())) return "Sin fecha disponible";
  return new Intl.DateTimeFormat("es-EC", {
    timeZone: "America/Guayaquil",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(fecha);
}
export const estadosTrabajo: Record<string, string> = {
  borrador: "Borrador",
  devuelta: "Devuelta",
  pendiente_aprobacion: "Pendiente de aprobación",
  cerrada: "Cerrada",
};
