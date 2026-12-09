import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';

export class CrearFirmaEditorialDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  nombre_publico_firma: string;

  @ValidateIf((_obj, valor: unknown) => valor !== undefined && valor !== null)
  @IsString()
  @MaxLength(2000)
  biografia?: string | null;
}
