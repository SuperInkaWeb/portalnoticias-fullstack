import {
  IsIn,
  IsUUID,
  Matches,
  ValidateIf,
  IsString,
  MaxLength,
  IsISO8601,
} from 'class-validator';

export class ListarPublicacionesDto {
  @ValidateIf((_o, valor) => valor !== undefined)
  @IsString()
  @MaxLength(200)
  @Matches(/\S/)
  q?: string;

  @ValidateIf((_o, valor) => valor !== undefined)
  @IsIn(['24h', '7d', '30d'])
  periodo?: string;

  @ValidateIf((_o, valor) => valor !== undefined)
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/,
  )
  desde?: string;

  @ValidateIf((_o, valor) => valor !== undefined)
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/,
  )
  hasta?: string;

  @ValidateIf((_o, valor) => valor !== undefined)
  @Matches(/^[1-9]\d{0,5}$/)
  pagina?: string;

  @ValidateIf((_o, valor) => valor !== undefined)
  @Matches(/^(?:[1-9]\d?|100)$/)
  limite?: string;

  @ValidateIf((_o, valor) => valor !== undefined)
  @IsUUID()
  id_seccion?: string;

  @ValidateIf((_o, valor) => valor !== undefined)
  @IsUUID()
  id_categoria?: string;

  @ValidateIf((_o, valor) => valor !== undefined)
  @IsIn(['nota', 'video', 'galeria', 'columna'])
  formato?: string;
}
