import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const Recortar = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class ImagenVersionDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID()
  id_recurso_multimedia: string;

  @IsIn(['portada', 'contenido', 'galeria'])
  funcion: 'portada' | 'contenido' | 'galeria';

  @ValidateIf(
    (obj: ImagenVersionDto, valor: unknown) =>
      obj.funcion === 'galeria' || valor !== undefined,
  )
  @IsInt()
  @Min(1)
  @Max(2147483647)
  orden?: number;

  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  texto_alternativo: string;

  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  credito: string;

  @ValidateIf((_obj, valor: unknown) => valor !== undefined && valor !== null)
  @Recortar()
  @IsString()
  @MaxLength(2000)
  pie?: string | null;
}

export class GuardarImagenesVersionDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ImagenVersionDto)
  imagenes: ImagenVersionDto[];
}
