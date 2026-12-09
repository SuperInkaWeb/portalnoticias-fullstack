import { AccesoGuard } from './acceso.guard';
import { Module } from '@nestjs/common';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import { AccesoService } from './acceso.service';
import { AccesoController } from './acceso.controller';

@Module({
  imports: [BaseDatosModule],
  providers: [AccesoService, AccesoGuard],
  controllers: [AccesoController],
  exports: [AccesoGuard, AccesoService],
})
export class AccesoModule {}
