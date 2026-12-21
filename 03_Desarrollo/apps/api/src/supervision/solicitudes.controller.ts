import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AccesoGuard,
  RequierePermiso,
  SinRenovarActividad,
  type SolicitudConCuenta,
} from '../acceso/acceso.guard';
import { SolicitudesService } from './solicitudes.service';
import {
  CrearSolicitudDto,
  ListarSolicitudesDto,
  ListarNotificacionesDto,
  ResolverSolicitudDto,
} from './dto/solicitud.dto';

@Controller('api')
@UseGuards(AccesoGuard)
export class SolicitudesController {
  constructor(private readonly solicitudes: SolicitudesService) {}

  @Get('solicitudes-editoriales')
  listar(@Req() req: SolicitudConCuenta, @Query() q: ListarSolicitudesDto) {
    return this.solicitudes.listar(req.cuentaPortal.id_usuario, q);
  }

  @Get('noticias/:id/solicitudes')
  porNoticia(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: ListarSolicitudesDto,
  ) {
    return this.solicitudes.listar(req.cuentaPortal.id_usuario, q, id);
  }

  @Get('noticias/:id/solicitudes/opciones')
  @RequierePermiso('solicitar_cambios')
  opciones(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.solicitudes.opciones(req.cuentaPortal.id_usuario, id);
  }

  @Post('noticias/:id/solicitudes')
  @RequierePermiso('solicitar_cambios')
  crear(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: CrearSolicitudDto,
  ) {
    return this.solicitudes.crear(req.cuentaPortal.id_usuario, id, datos);
  }

  @Post('solicitudes-editoriales/:id/resolver')
  @RequierePermiso('resolver_solicitudes')
  resolver(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: ResolverSolicitudDto,
  ) {
    return this.solicitudes.resolver(req.cuentaPortal.id_usuario, id, datos);
  }

  @Get('avisos-editoriales')
  avisos(@Req() req: SolicitudConCuenta) {
    return this.solicitudes.avisos(req.cuentaPortal.id_usuario);
  }

  @Get('notificaciones')
  notificaciones(@Req() req: SolicitudConCuenta, @Query() q: ListarNotificacionesDto) {
    return this.solicitudes.notificaciones(req.cuentaPortal.id_usuario, q);
  }

  @Get('notificaciones/contador')
  @SinRenovarActividad()
  contador(@Req() req: SolicitudConCuenta) {
    return this.solicitudes.contador(req.cuentaPortal.id_usuario);
  }

  @Post('notificaciones/marcar-todas')
  marcarTodas(@Req() req: SolicitudConCuenta) {
    return this.solicitudes.marcar(req.cuentaPortal.id_usuario);
  }

  @Post('notificaciones/:id/leida')
  marcar(@Req() req: SolicitudConCuenta, @Param('id', ParseUUIDPipe) id: string) {
    return this.solicitudes.marcar(req.cuentaPortal.id_usuario, id);
  }
}
