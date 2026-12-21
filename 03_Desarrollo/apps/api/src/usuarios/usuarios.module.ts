import { Auth0AdministracionService } from './auth0-administracion.service';
import { InvitacionesService } from './invitaciones.service';
import { Module } from '@nestjs/common';
import { AccesoModule } from '../acceso/acceso.module';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';
import { SolicitudesDatosService } from './solicitudes-datos.service';

@Module({
  imports: [AccesoModule, BaseDatosModule],
  controllers: [UsuariosController],
  providers: [UsuariosService, Auth0AdministracionService, InvitacionesService, SolicitudesDatosService],
})
export class UsuariosModule {}
