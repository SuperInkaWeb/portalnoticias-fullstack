import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsString,
  IsUUID,
  Matches,
  Min,
  ValidateIf,
} from 'class-validator';
import { ListarSeccionesConsultaDto } from './listar-secciones-consulta.dto';

const Recortar = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class CrearCategoriaDto {
  @IsUUID()
  id_seccion!: string;

  @Recortar()
  @IsString()
  @Matches(/\S/, { message: 'nombre_categoria debe contener texto' })
  nombre_categoria!: string;

  @IsInt()
  @Min(0)
  orden!: number;
}

export class ModificarCategoriaDto {
  @ValidateIf((_obj, valor) => valor !== undefined)
  @Recortar()
  @IsString()
  @Matches(/\S/, { message: 'nombre_categoria debe contener texto' })
  nombre_categoria?: string;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsInt()
  @Min(0)
  orden?: number;

  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsBoolean()
  activo?: boolean;
}

export class ListarCategoriasConsultaDto extends ListarSeccionesConsultaDto {
  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsUUID()
  id_seccion?: string;
}
