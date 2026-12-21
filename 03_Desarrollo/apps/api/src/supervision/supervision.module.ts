import { SolicitudesController } from './solicitudes.controller';
import { SolicitudesService } from './solicitudes.service';
import { Module } from '@nestjs/common';
import { AccesoModule } from '../acceso/acceso.module';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import { NoticiasModule } from '../noticias/noticias.module';
import { SupervisionController } from './supervision.controller';
import { SupervisionService } from './supervision.service';

@Module({
  imports: [AccesoModule, BaseDatosModule, NoticiasModule],
  controllers: [SupervisionController, SolicitudesController],
  providers: [SupervisionService, SolicitudesService],
})
export class SupervisionModule {}
