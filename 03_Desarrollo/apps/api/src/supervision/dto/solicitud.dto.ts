import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  ConsultarHistorialDto,
  FECHA_CON_ZONA,
} from '../../noticias/dto/borrador.dto';

export const tiposSolicitud = [
  'modificacion',
  'suspension',
  'cambio_horario',
  'cancelacion_programacion',
  'retiro',
  'republicacion',
] as const;
export class CrearSolicitudDto {
  @IsIn(tiposSolicitud)
  tipo!: (typeof tiposSolicitud)[number];

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/u)
  @MaxLength(5000)
  motivo!: string;

  @ValidateIf((_o, v) => v != null)
  @IsDateString({ strict: true })
  @Matches(FECHA_CON_ZONA)
  publicacion_propuesta_en?: string | null;

  @ValidateIf((_o, v) => v != null)
  @IsDateString({ strict: true })
  @Matches(FECHA_CON_ZONA)
  retiro_propuesto_en?: string | null;
}

export class ResolverSolicitudDto {
  @IsIn(['aprobada', 'rechazada'])
  estado!: 'aprobada' | 'rechazada';

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/u)
  @MaxLength(5000)
  resolucion!: string;
}

export class ListarSolicitudesDto extends ConsultarHistorialDto {
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(['pendiente', 'resueltas'])
  estado?: 'pendiente' | 'resueltas';
}

export class ListarNotificacionesDto extends ConsultarHistorialDto {
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(['todas', 'no_leidas'])
  filtro?: 'todas' | 'no_leidas';
}
