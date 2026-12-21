import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  FECHA_CON_ZONA,
  ListarTemasConsultaDto,
} from '../../noticias/dto/borrador.dto';

export class BandejaRevisionDto extends ListarTemasConsultaDto {
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(['pendiente_aprobacion', 'devuelta', 'cerrada', 'todos'])
  estado_trabajo?: string;

  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(['sin_publicar', 'programada', 'publicada', 'despublicada', 'expirada'])
  estado_publicacion?: string;

  @ValidateIf((_o, v) => v !== undefined)
  @IsUUID()
  id_usuario_editor?: string;

  @ValidateIf((_o, v) => v !== undefined)
  @IsUUID()
  id_seccion?: string;
}
export class DevolverRevisionDto {
  @IsUUID()
  id_version_noticia!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/u)
  @MaxLength(5000)
  observaciones!: string;
}
export class AprobarRevisionDto {
  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  confirmar_republicacion?: boolean;

  @IsUUID()
  id_version_noticia!: string;

  @IsIn(['inmediata', 'programada'])
  modalidad_autorizada!: 'inmediata' | 'programada';

  @ValidateIf((_o, v) => v != null)
  @IsDateString({ strict: true })
  @Matches(FECHA_CON_ZONA)
  publicacion_autorizada_en?: string | null;

  @ValidateIf((_o, v) => v != null)
  @IsDateString({ strict: true })
  @Matches(FECHA_CON_ZONA)
  retiro_autorizado_en?: string | null;

  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  destacar?: boolean;

  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(5)
  posicion_destacado?: number;
}

export class DespublicarNoticiaDto {
  @IsUUID()
  id_version_publica!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/u)
  @MaxLength(5000)
  motivo!: string;
}
