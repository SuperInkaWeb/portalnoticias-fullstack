export function contarPalabras(texto: string): number {
  return texto.match(/\S+/gu)?.length ?? 0;
}
