export type DatosImagen = {
  tamano_bytes: number;
  ancho_px: number;
  alto_px: number;
  formato: "jpeg" | "png" | "webp";
};
export type PreparacionImagen = {
  original: DatosImagen;
  resultado: DatosImagen;
  decision: string;
  calidad: number | null;
  intentos: number;
  aviso: string | null;
  reduccion_porcentaje: number;
  tipo: string;
  contenido_base64: string;
  conservar_original_permitido?: boolean;
};
export type ImagenElegida = { archivo: File; ancho: number; alto: number };
export const pesoImagen = (bytes: number) =>
  bytes < 1_000_000
    ? `${(bytes / 1000).toFixed(1)} KB`
    : `${(bytes / 1_000_000).toFixed(2)} MB`;
export function validarOriginal(archivo: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(archivo.type) ||
    !archivo.size
  )
    return "Selecciona una imagen JPEG, PNG o WebP válida.";
  return archivo.size > 10_000_000
    ? "El original supera 10 MB. Selecciona un archivo más pequeño."
    : "";
}
export function validarPreparada(imagen: ImagenElegida) {
  if (imagen.archivo.size > 2_000_000)
    return "La imagen preparada supera 2 MB. Ajusta las opciones antes de guardar.";
  return Math.min(imagen.ancho, imagen.alto) < 600
    ? "La imagen debe conservar al menos 600 × 600 píxeles."
    : "";
}
export function archivoPreparado(
  datos: PreparacionImagen,
  nombre: string,
): ImagenElegida {
  const bytes = Uint8Array.from(atob(datos.contenido_base64), (c) =>
    c.charCodeAt(0),
  );
  const ext =
    datos.resultado.formato === "jpeg" ? "jpg" : datos.resultado.formato;
  return {
    archivo: new File(
      [bytes],
      `${nombre.replace(/\.[^.]+$/, "")}-preparada.${ext}`,
      { type: datos.tipo },
    ),
    ancho: datos.resultado.ancho_px,
    alto: datos.resultado.alto_px,
  };
}
export function explicarPreparacion(datos: PreparacionImagen) {
  const textos: Record<string, string> = {
    original_liviano:
      "Conservamos el original: ya tiene un peso y dimensiones adecuados.",
    original_mas_liviano: "Conservamos el original: la conversión pesaba más.",
    comprimida: "Preparamos una copia WebP más ligera.",
    reducida_y_comprimida:
      "Reducimos las dimensiones y preparamos una copia WebP.",
  };
  return textos[datos.decision] ?? "Imagen preparada para revisar.";
}
export async function ajustarImagen(
  original: File,
  tipo: string,
  calidad: number,
  limite: number,
): Promise<ImagenElegida> {
  const url = URL.createObjectURL(original);
  try {
    const imagen = new Image();
    await new Promise<void>((resolve, reject) => {
      imagen.onload = () => resolve();
      imagen.onerror = () => reject(new Error("No se pudo abrir la imagen."));
      imagen.src = url;
    });
    if (imagen.naturalWidth * imagen.naturalHeight > 20_000_000)
      throw new Error("La imagen supera 20 megapíxeles.");
    const factor = limite ? Math.min(1, limite / imagen.naturalWidth) : 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(imagen.naturalWidth * factor);
    canvas.height = Math.round(imagen.naturalHeight * factor);
    const ctx = canvas.getContext("2d");
    if (!ctx)
      throw new Error("No se pudo preparar la imagen en este navegador.");
    if (tipo === "image/jpeg") {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(imagen, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, tipo, calidad / 100),
    );
    if (!blob || blob.type !== tipo)
      throw new Error("Este navegador no admite el formato seleccionado.");
    return {
      archivo: new File(
        [blob],
        `imagen-preparada.${tipo === "image/jpeg" ? "jpg" : tipo.split("/")[1]}`,
        { type: tipo },
      ),
      ancho: canvas.width,
      alto: canvas.height,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
