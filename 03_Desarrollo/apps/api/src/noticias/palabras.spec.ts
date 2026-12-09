import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ModificarBorradorDto } from './dto/borrador.dto';
import { contarPalabras } from './palabras';

describe('Resumen de hasta 300 palabras', () => {
  it.each(['', ' \t\n ', 'hola\tmundo\nnoticias', 'uno\u00a0dos'])(
    'cuenta espacios y saltos de línea: %j',
    (texto) => {
      expect(contarPalabras(texto)).toBe(
        texto.trim() ? texto.trim().split(/\s+/u).length : 0,
      );
    },
  );
  it.each([null, '', 'palabra '.repeat(300).trim(), 'ñ'.repeat(301)])(
    'acepta un resumen opcional o dentro del límite',
    (resumen_breve) => {
      expect(
        validateSync(plainToInstance(ModificarBorradorDto, { resumen_breve })),
      ).toEqual([]);
    },
  );
  it('rechaza 301 palabras con un mensaje claro', () => {
    const errores = validateSync(
      plainToInstance(ModificarBorradorDto, {
        resumen_breve: 'palabra '.repeat(301),
      }),
    );
    expect(errores[0].constraints).toEqual({
      resumenMaximoPalabras: 'El resumen breve admite hasta 300 palabras.',
    });
  });
});
