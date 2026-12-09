import { IsString, IsUUID, MaxLength, Matches } from 'class-validator';

export class ConfirmarPapeleraDto {
  @IsUUID()
  id_version_noticia!: string;

  @IsString()
  @MaxLength(140)
  @Matches(/\S/u)
  titulo_confirmacion!: string;
}
