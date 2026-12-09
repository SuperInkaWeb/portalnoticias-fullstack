import { Module } from '@nestjs/common';
import { AccesoModule } from '../acceso/acceso.module';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import { NoticiasController } from './noticias.controller';
import { NoticiasService } from './noticias.service';
import { YoutubeService } from './youtube.service';

@Module({
  imports: [AccesoModule, BaseDatosModule],
  controllers: [NoticiasController],
  providers: [NoticiasService, YoutubeService],
  exports: [NoticiasService],
})
export class NoticiasModule {}
