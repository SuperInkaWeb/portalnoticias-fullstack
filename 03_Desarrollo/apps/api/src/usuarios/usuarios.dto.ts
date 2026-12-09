import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class InvitarUsuarioDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/u)
  @MaxLength(120)
  nombre_usuario!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  correo!: string;

  @IsIn(['editor', 'supervisor'])
  rol!: 'editor' | 'supervisor';
}

export class ListarUsuariosDto {
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^[1-9]\d{0,5}$/)
  pagina?: string;

  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^(?:[1-9]\d?|100)$/)
  limite?: string;

  @ValidateIf((_o, v) => v !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(120)
  buscar?: string;
}
