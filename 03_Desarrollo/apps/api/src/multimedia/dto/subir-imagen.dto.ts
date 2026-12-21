import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, IsUUID } from 'class-validator';

export class SubirImagenDto {
  @IsUUID()
  id_operacion: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  credito_origen: string;
}
