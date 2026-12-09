import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsString,
  Matches,
  Min,
  ValidateIf,
} from 'class-validator';

const Recortar = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class CrearSeccionDto {
  @Recortar()
  @IsString()
  @Matches(/\S/, { message: 'nombre_seccion debe contener texto' })
  nombre_seccion!: string;

  @IsInt()
  @Min(0)
  orden!: number;
}

export class ModificarSeccionDto {
  @ValidateIf((_obj, valor) => valor !== undefined)
  @Recortar()
  @IsString()
  @Matches(/\S/, { message: 'nombre_seccion debe contener texto' })
  nombre_seccion?: string;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsInt()
  @Min(0)
  orden?: number;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsBoolean()
  activo?: boolean;
}
