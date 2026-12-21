import { AdministracionNoticiasController } from './administracion-noticias.controller';
import { Module } from '@nestjs/common';
import { AccesoModule } from '../acceso/acceso.module';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import { NoticiasController } from './noticias.controller';
import { NoticiasService } from './noticias.service';
import { YoutubeService } from './youtube.service';
import { ImportacionInstitucionalController } from './importacion-institucional.controller';
import { ImportacionInstitucionalService } from './importacion-institucional.service';

@Module({
  imports: [AccesoModule, BaseDatosModule],
  controllers: [NoticiasController, AdministracionNoticiasController, ImportacionInstitucionalController],
  providers: [NoticiasService, YoutubeService, ImportacionInstitucionalService],
  exports: [NoticiasService],
})
export class NoticiasModule {}
