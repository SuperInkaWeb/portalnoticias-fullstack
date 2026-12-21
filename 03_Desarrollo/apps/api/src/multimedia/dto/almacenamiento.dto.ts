import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
export class EliminarImagenDto {
  @IsUUID() confirmacion: string;
}
export class CambiarCuotaDto {
  @IsInt() @Min(0) @Max(1_000_000_000_000) limite_bytes: number;
  @IsString() @MaxLength(200) confirmacion_nombre: string;
}
export class ListarAlmacenamientoDto {
  @IsOptional() @IsString() @MaxLength(200) buscar?: string;
  @IsOptional() @IsIn(['todos', 'proximos', 'agotados']) filtro?: string;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  pagina?: number;
}
