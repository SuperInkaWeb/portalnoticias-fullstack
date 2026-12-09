import type { Noticia } from "./modelos";
export const idNoticiaPrueba = "11111111-1111-4111-8111-111111111111";
export const noticiaPrueba = (): Noticia => ({
  id_noticia: idNoticiaPrueba,
  id_version_publica: null,
  estado_publicacion: "sin_publicar",
  actualizada_en: "2026-11-24T15:00:00Z",
  versiones: [
    {
      id_version_noticia: "22222222-2222-4222-8222-222222222222",
      numero: 1,
      titulo: "Feria comunitaria",
      antetitulo: "Cultura",
      resumen_breve: "Encuentro entre vecinos.",
      cuerpo_html: "<p>Contenido guardado.</p>",
      fuentes: null,
      formato: "nota",
      fecha_hecho: null,
      id_seccion: "s1",
      id_categoria: "c1",
      estado_trabajo: "borrador",
      actualizada_en: "2026-11-24T15:00:00Z",
      autores: [
        {
          id_firma_editorial: "f1",
          posicion: 1,
          nombre_publico_autor: "Ana",
          biografia: "Periodista",
        },
      ],
      etiquetas: [],
      usos_multimedia: [],
    },
  ],
});
export const respuestaEditorial = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status });
export function catalogoPrueba(ruta: string) {
  if (ruta.endsWith("catalogos/secciones"))
    return [
      { id_seccion: "s1", nombre_seccion: "Cultura" },
      { id_seccion: "s2", nombre_seccion: "Deportes" },
    ];
  if (ruta.endsWith("catalogos/categorias"))
    return [
      { id_categoria: "c1", id_seccion: "s1", nombre_categoria: "Teatro" },
      { id_categoria: "c2", id_seccion: "s2", nombre_categoria: "Fútbol" },
    ];
  if (ruta.endsWith("catalogos/etiquetas"))
    return [{ id_etiqueta: "e1", nombre_etiqueta: "Comunidad" }];
  if (ruta.endsWith("noticias/firmas"))
    return ["Ana", "Luis", "María", "Pedro"].map((nombre, i) => ({
      id_firma_editorial: "f" + (i + 1),
      nombre_publico_firma: nombre,
      biografia: null,
    }));
  return null;
}
