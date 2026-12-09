import { IsOptional, Matches } from 'class-validator';

export class ListarSeccionesConsultaDto {
  @IsOptional()
  @Matches(/^(?:[1-9]\d?|100)$/, {
    message: 'limite debe ser un entero entre 1 y 100',
  })
  limite?: string;
}
