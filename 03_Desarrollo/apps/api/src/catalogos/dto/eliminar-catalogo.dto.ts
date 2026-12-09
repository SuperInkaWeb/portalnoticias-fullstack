import { IsString, Matches, MaxLength } from 'class-validator';

export class EliminarCatalogoDto {
  @IsString()
  @Matches(/\S/u)
  @MaxLength(200)
  nombre_confirmacion!: string;
}
