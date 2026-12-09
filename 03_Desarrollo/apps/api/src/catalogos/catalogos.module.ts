import { AccesoModule } from '../acceso/acceso.module';
import { Module } from '@nestjs/common';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import { CatalogosController } from './catalogos.controller';
import { CatalogosService } from './catalogos.service';

@Module({
  imports: [BaseDatosModule, AccesoModule],
  controllers: [CatalogosController],
  providers: [CatalogosService],
})
export class CatalogosModule {}
