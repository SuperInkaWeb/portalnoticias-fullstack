import { Type } from 'class-transformer';
import { ArrayMaxSize, Equals, IsArray, IsBoolean, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';

export const ICONOS_SOCIALES = ['facebook', 'instagram', 'tiktok', 'x', 'youtube', 'linkedin', 'generico'] as const;

export class EnlaceSocialDto {
  @IsString() @MinLength(1) @MaxLength(60) titulo!: string;
  @IsString() @MaxLength(2048) url!: string;
  @IsOptional() @IsIn(ICONOS_SOCIALES) icono?: string;
}

export class ConfiguracionDto {
  @IsOptional() @IsBoolean() sugerir_publicidad?: boolean;
  @IsString() @MinLength(1) @MaxLength(120) nombre_portal!: string;
  @IsOptional() @IsString() @MaxLength(200) lema?: string | null;
  @IsOptional() @IsString() @MaxLength(2048) logo_url?: string | null;
  @IsOptional() @IsString() @MaxLength(2048) favicon_url?: string | null;
  @IsOptional() @IsString() @MaxLength(3000) descripcion_institucional?: string | null;
  @IsOptional() @IsEmail() @MaxLength(254) correo_contacto?: string | null;
  @IsOptional() @IsString() @Matches(/^[+\d ()-]{3,40}$/) telefono_contacto?: string | null;
  @IsOptional() @IsString() @MaxLength(50000) politica_privacidad?: string | null;
  @IsOptional() @IsString() @MaxLength(50000) terminos_condiciones?: string | null;
  @Equals('America/Lima') zona_horaria!: string;
  @IsIn(['es-PE', 'es-ES', 'en-US']) idioma!: string;
  @Matches(/^[A-Z]{2}$/) pais!: string;
  @IsArray() @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => EnlaceSocialDto)
  enlaces_sociales!: EnlaceSocialDto[];
}
