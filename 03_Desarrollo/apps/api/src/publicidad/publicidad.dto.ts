import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { FECHA_CON_ZONA } from '../noticias/dto/borrador.dto';

export const espacios = ['superior', 'lateral', 'inferior'] as const;
export type Ubicacion = (typeof espacios)[number];
const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class BannerDto {
  @Transform(recortar)
  @IsString()
  @Matches(/\S/u)
  @MaxLength(140)
  nombre_banner!: string;

  @IsIn(espacios)
  ubicacion!: Ubicacion;

  @Transform(recortar)
  @IsString()
  @Matches(/\S/u)
  @MaxLength(500)
  texto_alternativo!: string;

  @Transform(recortar)
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(2048)
  destino_url?: string;

  @IsDateString({ strict: true })
  @Matches(FECHA_CON_ZONA)
  inicio_en!: string;

  @IsDateString({ strict: true })
  @Matches(FECHA_CON_ZONA)
  fin_en!: string;

  @ValidateIf((_o, v) => v !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  activo?: boolean;

  @ValidateIf((_o, v) => v !== undefined)
  @IsDateString({ strict: true })
  @Matches(FECHA_CON_ZONA)
  actualizado_en?: string;
}

export class EstadoBannerDto {
  @IsBoolean()
  activo!: boolean;
}

export class ModoPublicidadDto {
  @IsIn(['propia', 'adsense', 'desactivada'])
  modalidad!: 'propia' | 'adsense' | 'desactivada';

  @ValidateIf((o) => o.modalidad === 'adsense')
  @IsString()
  @Matches(/^ca-pub-[0-9]{16}$/)
  adsense_cliente?: string;

  @ValidateIf((o) => o.modalidad === 'adsense')
  @IsString()
  @Matches(/^[0-9]{1,20}$/)
  adsense_unidad?: string;
}

export class EliminarBannerDto {
  @Transform(recortar)
  @IsString()
  @Matches(/\S/u)
  @MaxLength(140)
  nombre_banner!: string;
}
