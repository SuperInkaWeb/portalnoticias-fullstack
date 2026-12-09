import { Module } from '@nestjs/common';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import { PublicacionesService } from './publicaciones.service';
import { PublicacionesProceso } from './publicaciones.proceso';

@Module({
  imports: [BaseDatosModule],
  providers: [PublicacionesService, PublicacionesProceso],
  exports: [PublicacionesService],
})
export class PublicacionesModule {}
