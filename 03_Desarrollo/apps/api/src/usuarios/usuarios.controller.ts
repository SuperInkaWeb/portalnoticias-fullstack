import {
  Controller,
  Param,
  ParseUUIDPipe,
  Patch,
  Req,
  Get,
  Post,
  Body,
  Query,
  UseGuards,
  Delete,
} from '@nestjs/common';
import { AccesoGuard, RequierePermiso } from '../acceso/acceso.guard';
import type { SolicitudConCuenta } from '../acceso/acceso.guard';
import { InvitacionesService } from './invitaciones.service';
import {
  InvitarUsuarioDto,
  ListarUsuariosDto,
  AsignarSupervisorDto,
  CambiarPerfilDto,
  ModificarInvitacionDto,
  RecuperarCorreoDto,
  SolicitarDatosDto,
  ResolverDatosDto,
  EliminarInvitacionDto,
  EliminarInvitacionLocalDto,
} from './usuarios.dto';
import { UsuariosService } from './usuarios.service';
import { SolicitudesDatosService } from './solicitudes-datos.service';

@Controller('api/usuarios')
export class UsuariosController {
  constructor(
    private readonly usuarios: UsuariosService,
    private readonly invitaciones: InvitacionesService,
    private readonly solicitudes: SolicitudesDatosService,
  ) {}

  @Get()
  @RequierePermiso('gestionar_usuarios')
  listar(@Query() query: ListarUsuariosDto) {
    return this.invitaciones.listar(query);
  }

  @Get('mi-perfil')
  @UseGuards(AccesoGuard)
  miPerfil(@Req() req: SolicitudConCuenta) { return this.usuarios.miPerfil(req.cuentaPortal.id_usuario); }

  @Get('supervisores')
  @RequierePermiso('gestionar_usuarios')
  supervisores() {
    return this.usuarios.supervisores();
  }

  @Patch(':id/supervisor')
  @RequierePermiso('gestionar_usuarios')
  asignarSupervisor(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AsignarSupervisorDto,
  ) {
    return this.usuarios.asignarSupervisor(
      req.cuentaPortal.id_usuario,
      id,
      dto.id_supervisor,
    );
  }

  @Patch(':id/perfil')
  @RequierePermiso('gestionar_usuarios')
  modificarPerfil(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CambiarPerfilDto,
  ) {
    return this.usuarios.modificarPerfil(
      req.cuentaPortal.id_usuario,
      id,
      dto.rol,
      dto.id_supervisor,
    );
  }

  @Get('configuracion-alta')
  @RequierePermiso('gestionar_usuarios')
  configuracion() {
    return this.invitaciones.configuracion();
  }

  @Post('invitaciones')
  @RequierePermiso('gestionar_usuarios')
  invitar(@Req() req: SolicitudConCuenta, @Body() dto: InvitarUsuarioDto) {
    return this.invitaciones.invitar(req.cuentaPortal.id_usuario, dto);
  }

  @Post(':id/reenviar-invitacion')
  @RequierePermiso('gestionar_usuarios')
  reenviar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invitaciones.reenviar(req.cuentaPortal.id_usuario, id);
  }

  @Patch(':id/desactivar')
  @RequierePermiso('gestionar_usuarios')
  desactivar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.usuarios.desactivar(req.cuentaPortal.id_usuario, id);
  }
  @Patch(':id/activar')
  @RequierePermiso('gestionar_usuarios')
  activar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.usuarios.activar(req.cuentaPortal.id_usuario, id);
  }

  @Patch(':id/invitacion')
  @RequierePermiso('gestionar_usuarios')
  modificarInvitacion(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModificarInvitacionDto,
  ) {
    return this.invitaciones.modificarPendiente(
      req.cuentaPortal.id_usuario,
      id,
      dto,
    );
  }

  @Post(':id/cancelar-invitacion')
  @RequierePermiso('gestionar_usuarios')
  cancelarInvitacion(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invitaciones.cancelar(req.cuentaPortal.id_usuario, id);
  }

  @Delete(':id/invitacion')
  @RequierePermiso('gestionar_usuarios')
  eliminarInvitacion(@Req() req: SolicitudConCuenta, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EliminarInvitacionDto) { return this.invitaciones.eliminar(req.cuentaPortal.id_usuario, id, dto.confirmacion); }

  @Delete(':id/invitacion-local')
  @RequierePermiso('gestionar_usuarios')
  eliminarInvitacionLocal(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EliminarInvitacionLocalDto,
  ) {
    return this.invitaciones.eliminarLocal(req.cuentaPortal.id_usuario, id, dto.confirmacion);
  }

  @Post(':id/recuperar-correo')
  @RequierePermiso('gestionar_usuarios')
  recuperarCorreo(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecuperarCorreoDto,
  ) {
    return this.invitaciones.recuperarCorreo(
      req.cuentaPortal.id_usuario,
      id,
      dto,
    );
  }

  @Get('solicitudes-datos/equipo')
  @RequierePermiso('solicitar_datos_personales')
  equipo(@Req() req: SolicitudConCuenta) {
    return req.cuentaPortal.rol === 'supervisor'
      ? this.solicitudes.equipo(req.cuentaPortal.id_usuario)
      : [];
  }

  @Post('solicitudes-datos')
  @RequierePermiso('solicitar_datos_personales')
  solicitarDatos(
    @Req() req: SolicitudConCuenta,
    @Body() dto: SolicitarDatosDto,
  ) {
    return this.solicitudes.solicitar(req.cuentaPortal.id_usuario, dto);
  }

  @Get('solicitudes-datos')
  @RequierePermiso('gestionar_usuarios')
  pendientes() {
    return this.solicitudes.pendientes();
  }

  @Post('solicitudes-datos/:id/resolver')
  @RequierePermiso('gestionar_usuarios')
  resolverDatos(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolverDatosDto,
  ) {
    return this.solicitudes.resolver(
      req.cuentaPortal.id_usuario,
      id,
      dto.aprobar,
    );
  }
}
