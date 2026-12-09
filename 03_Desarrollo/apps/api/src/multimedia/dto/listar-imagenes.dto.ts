import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

const NumeroEntero = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  );

export class ListarImagenesDto {
  @IsOptional()
  @NumeroEntero()
  @IsInt()
  @Min(1)
  @Max(999999)
  pagina?: number;

  @IsOptional()
  @NumeroEntero()
  @IsInt()
  @Min(1)
  @Max(100)
  limite?: number;
}
