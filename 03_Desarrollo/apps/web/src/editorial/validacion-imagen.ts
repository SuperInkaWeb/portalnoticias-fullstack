export const MAXIMO_IMAGEN_BYTES = 2_000_000;
export function portadaCompatible(ancho?: number | null, alto?: number | null) {
  return (
    !!ancho && !!alto && ancho >= 1280 && alto >= 720 && ancho * 9 === alto * 16
  );
}
export function pesoImagen(bytes: number) {
  return `${(bytes / 1_000_000).toLocaleString("es-PE", { maximumFractionDigits: 2 })} MB`;
}
export async function validarArchivo(archivo: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(archivo.type))
    throw new Error("Selecciona una imagen JPEG, PNG o WebP.");
  const extension = archivo.name.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  const formato = extension === "jpg" ? "jpeg" : extension;
  if (archivo.type !== `image/${formato}`)
    throw new Error("La extensión no coincide con el tipo de imagen.");
  if (!archivo.size || archivo.size > MAXIMO_IMAGEN_BYTES)
    throw new Error("La imagen debe pesar como máximo 2 MB (2 000 000 bytes).");
  const url = URL.createObjectURL(archivo);
  try {
    const imagen = new Image();
    imagen.src = url;
    await imagen.decode();
    if (imagen.naturalWidth < 600 || imagen.naturalHeight < 600)
      throw new Error("La imagen debe medir al menos 600 × 600 píxeles.");
    return { ancho: imagen.naturalWidth, alto: imagen.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}
