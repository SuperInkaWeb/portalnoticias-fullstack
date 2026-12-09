import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateBy,
} from 'class-validator';
import { contarPalabras } from '../palabras';

const Recortar = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
export const FECHA_CON_ZONA =
  /^(?!0000)\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/;

export class ModificarBorradorDto {
  @ValidateIf((_obj, valor) => valor != null)
  @IsIn(['inmediata', 'programada'])
  modalidad_propuesta?: 'inmediata' | 'programada' | null;

  @ValidateIf((_obj, valor) => valor != null)
  @IsDateString({ strict: true })
  @Matches(FECHA_CON_ZONA)
  publicacion_propuesta_en?: string | null;

  @ValidateIf((_obj, valor) => valor != null)
  @IsDateString({ strict: true })
  @Matches(FECHA_CON_ZONA)
  retiro_propuesto_en?: string | null;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsBoolean()
  destacado_propuesto?: boolean;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsBoolean()
  mostrar_portada_en_tarjeta?: boolean;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  id_etiquetas?: string[];

  @ValidateIf((_obj, valor) => valor != null)
  @IsString()
  cuerpo_html?: string | null;

  @ValidateIf((_obj, valor) => valor != null)
  @Recortar()
  @IsString()
  fuentes?: string | null;

  @ValidateIf((_obj, valor) => valor != null)
  @Recortar()
  @IsString()
  @MaxLength(2048)
  @IsNotEmpty()
  video_youtube_url?: string | null;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @Recortar()
  @IsString()
  @Matches(/\S/u)
  @MaxLength(140)
  titulo?: string;

  @ValidateIf((_obj, valor) => valor != null)
  @Recortar()
  @IsString()
  antetitulo?: string | null;

  @ValidateIf((_obj, valor) => valor != null)
  @Recortar()
  @IsString()
  @ValidateBy({
    name: 'resumenMaximoPalabras',
    validator: {
      validate: (valor: unknown) =>
        typeof valor === 'string' && contarPalabras(valor) <= 300,
      defaultMessage: () => 'El resumen breve admite hasta 300 palabras.',
    },
  })
  resumen_breve?: string | null;

  @ValidateIf((_obj, valor) => valor != null)
  @IsUUID()
  id_seccion?: string | null;

  @ValidateIf((_obj, valor) => valor != null)
  @IsUUID()
  id_categoria?: string | null;

  @ValidateIf((_obj, valor) => valor != null)
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  fecha_hecho?: string | null;

  @ValidateIf((_obj, valor) => valor != null)
  @IsIn(['nota', 'video', 'galeria', 'columna'])
  formato?: string | null;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsArray()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  id_firmas_autoras?: string[];
}

export class CrearBorradorDto {
  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsIn(['nota', 'video', 'galeria', 'columna'])
  formato?: 'nota' | 'video' | 'galeria' | 'columna';

  @Recortar()
  @IsString()
  @Matches(/\S/u)
  @MaxLength(140)
  titulo!: string;
}

export class ListarTemasConsultaDto {
  @ValidateIf((_obj, valor) => valor !== undefined)
  @Recortar()
  @IsString()
  @Matches(/\S/u)
  buscar?: string;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @Matches(/^(?:[1-9]\d?|100)$/)
  limite?: string;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @Matches(/^[1-9]\d{0,5}$/)
  pagina?: string;
}

export class ListarBorradoresDto extends ListarTemasConsultaDto {
  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsIn(['borrador', 'devuelta'])
  estado_trabajo?: string;
}

export class ListarMisTemasDto extends ListarTemasConsultaDto {
  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsIn(['borrador', 'devuelta', 'pendiente_aprobacion', 'cerrada'])
  estado_trabajo?: string;
}

export class EnviarRevisionDto {
  @IsUUID()
  id_version_noticia!: string;
}

export class ConsultarHistorialDto {
  @ValidateIf((_obj, valor) => valor !== undefined)
  @Matches(/^(?:[1-9]\d?|100)$/)
  limite?: string;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @Matches(/^[1-9]\d{0,5}$/)
  pagina?: string;
}
