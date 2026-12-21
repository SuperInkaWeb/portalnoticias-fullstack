import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsBoolean,
  IsUUID,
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
  @IsIn(['superadmin','supervisor','editor'])
  perfil?: string;

  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(['activos','desactivados','pendientes','vencidas','fallidas','canceladas'])
  acceso?: string;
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

export class AsignarSupervisorDto {
  @IsUUID()
  id_supervisor!: string;
}

export class CambiarPerfilDto {
  @IsIn(['editor', 'supervisor'])
  rol!: 'editor' | 'supervisor';
  @ValidateIf((_o, v) => v !== undefined)
  @IsUUID()
  id_supervisor?: string;
}

export class ModificarInvitacionDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/\S/u)
  @MaxLength(120)
  nombre_usuario!: string;
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  correo!: string;
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsUUID()
  id_supervisor?: string | null;
}

export class RecuperarCorreoDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  correo!: string;
  @IsIn([true]) identidad_comprobada!: true;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/\S/u)
  @MaxLength(200)
  referencia!: string;
}

export class SolicitarDatosDto {
  @IsIn(['nombre', 'correo']) tipo!: 'nombre' | 'correo';
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/\S/u)
  @MaxLength(254)
  valor!: string;
  @ValidateIf((_o, v) => v !== undefined)
  @IsUUID()
  id_usuario?: string;
}

export class ResolverDatosDto {
  @IsBoolean() aprobar!: boolean;
}

export class EliminarInvitacionDto {
  @IsIn(['ELIMINAR INVITACIÓN']) confirmacion!: string;
}

export class EliminarInvitacionLocalDto {
  @IsIn(['ELIMINAR SOLO EN SUPERINKA'])
  confirmacion!: string;
}
