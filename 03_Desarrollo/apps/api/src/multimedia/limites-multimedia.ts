export const MAXIMO_IMAGEN_BYTES = 2_000_000; // 2 MB

export const ANCHO_MINIMO_IMAGEN = 600; // 600 px
export const ALTO_MINIMO_IMAGEN = 600; // 600 px

export const ANCHO_MINIMO_PORTADA = 1280; // 1280 px
export const ALTO_MINIMO_PORTADA = 720; // 720 px

export function portadaCompatible(
  ancho: number | null,
  alto: number | null,
): boolean {
  return (
    !!ancho &&
    !!alto &&
    ancho >= ANCHO_MINIMO_PORTADA &&
    alto >= ALTO_MINIMO_PORTADA &&
    ancho * 9 === alto * 16
  );
}
