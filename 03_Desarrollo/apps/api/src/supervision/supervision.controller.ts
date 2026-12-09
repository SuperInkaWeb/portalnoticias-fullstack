import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { RequierePermiso } from '../acceso/acceso.guard';
import type { SolicitudConCuenta } from '../acceso/acceso.guard';
import { ConsultarHistorialDto } from '../noticias/dto/borrador.dto';
import {
  AprobarRevisionDto,
  BandejaRevisionDto,
  DevolverRevisionDto,
  DespublicarNoticiaDto,
} from './dto/revision.dto';
import { SupervisionService } from './supervision.service';

@Controller('api/supervision/noticias')
@RequierePermiso('resolver_revision')
export class SupervisionController {
  constructor(private readonly supervision: SupervisionService) {}

  @Post(':id/despublicar')
  @RequierePermiso('despublicar')
  @HttpCode(200)
  despublicar(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: SolicitudConCuenta,
    @Body() datos: DespublicarNoticiaDto,
  ) {
    return this.supervision.despublicar(req.cuentaPortal.id_usuario, id, datos);
  }

  @Get()
  listar(@Query() consulta: BandejaRevisionDto) {
    return this.supervision.listar(consulta);
  }

  @Get(':id')
  consultar(@Param('id', ParseUUIDPipe) id: string) {
    return this.supervision.consultar(id);
  }

  @Get(':id/historial')
  historial(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() consulta: ConsultarHistorialDto,
  ) {
    return this.supervision.historial(
      id,
      Number(consulta.pagina ?? 1),
      Number(consulta.limite ?? 20),
    );
  }

  @Post(':id/devolver')
  @HttpCode(200)
  devolver(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: SolicitudConCuenta,
    @Body() datos: DevolverRevisionDto,
  ) {
    return this.supervision.devolver(req.cuentaPortal.id_usuario, id, datos);
  }

  @Post(':id/aprobar')
  @HttpCode(200)
  aprobar(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: SolicitudConCuenta,
    @Body() datos: AprobarRevisionDto,
  ) {
    return this.supervision.aprobar(req.cuentaPortal.id_usuario, id, datos);
  }
}
