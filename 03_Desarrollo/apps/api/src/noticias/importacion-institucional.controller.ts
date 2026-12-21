import { Body, Controller, Post, Req } from '@nestjs/common';
import { IsObject, IsString, Matches } from 'class-validator';
import {
  RequierePermiso,
  type SolicitudConCuenta,
} from '../acceso/acceso.guard';
import { ImportacionInstitucionalService } from './importacion-institucional.service';

class ManifiestoDto {
  @IsObject() manifiesto!: Record<string, unknown>;
}
class ImportarDto extends ManifiestoDto {
  @Matches(/^[a-f0-9]{64}$/) digest!: string;
  @IsString() confirmacion!: string;
}

@Controller('api/administracion/importacion-institucional')
@RequierePermiso('gestionar_publicaciones')
export class ImportacionInstitucionalController {
  constructor(private readonly servicio: ImportacionInstitucionalService) {}
  @Post('validar') validar(
    @Req() req: SolicitudConCuenta,
    @Body() dto: ManifiestoDto,
  ) {
    return this.servicio.procesar(req.cuentaPortal.id_usuario, dto.manifiesto);
  }
  @Post('importar') importar(
    @Req() req: SolicitudConCuenta,
    @Body() dto: ImportarDto,
  ) {
    return this.servicio.procesar(
      req.cuentaPortal.id_usuario,
      dto.manifiesto,
      dto,
    );
  }
}
