import { Transform } from 'class-transformer';
import { IsBoolean, IsString, Matches, ValidateIf } from 'class-validator';
import { ListarSeccionesConsultaDto } from './listar-secciones-consulta.dto';

export function normalizarNombreEtiqueta(nombre: string): string {
  return nombre.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

const NormalizarNombre = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizarNombreEtiqueta(value) : value,
  );

export class CrearEtiquetaDto {
  @NormalizarNombre()
  @IsString()
  @Matches(/\S/u, { message: 'nombre_etiqueta debe contener texto' })
  nombre_etiqueta!: string;
}

export class ModificarEtiquetaDto {
  @ValidateIf((_obj, valor) => valor !== undefined)
  @NormalizarNombre()
  @IsString()
  @Matches(/\S/u, { message: 'nombre_etiqueta debe contener texto' })
  nombre_etiqueta?: string;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsBoolean()
  activo?: boolean;
}

export class ListarEtiquetasConsultaDto extends ListarSeccionesConsultaDto {
  @ValidateIf((_obj, valor) => valor !== undefined)
  @NormalizarNombre()
  @IsString()
  @Matches(/\S/u, { message: 'buscar debe contener texto' })
  buscar?: string;
}
