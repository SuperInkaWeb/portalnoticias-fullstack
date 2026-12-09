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
} from '@nestjs/common';
import { RequierePermiso } from '../acceso/acceso.guard';
import type { SolicitudConCuenta } from '../acceso/acceso.guard';
import { InvitacionesService } from './invitaciones.service';
import { InvitarUsuarioDto, ListarUsuariosDto } from './usuarios.dto';
import { UsuariosService } from './usuarios.service';

@Controller('api/usuarios')
export class UsuariosController {
  constructor(
    private readonly usuarios: UsuariosService,
    private readonly invitaciones: InvitacionesService,
  ) {}

  @Get()
  @RequierePermiso('gestionar_usuarios')
  listar(@Query() query: ListarUsuariosDto) {
    return this.invitaciones.listar(query);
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
}
