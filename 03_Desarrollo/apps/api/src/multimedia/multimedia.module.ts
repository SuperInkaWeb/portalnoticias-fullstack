import { Module } from '@nestjs/common';
import { AccesoModule } from '../acceso/acceso.module';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import { CloudinaryModule } from './cloudinary.module';
import { MultimediaController } from './multimedia.controller';
import { MultimediaService } from './multimedia.service';
import { PrepararImagenService } from './preparar-imagen.service';

@Module({
  imports: [AccesoModule, BaseDatosModule, CloudinaryModule],
  controllers: [MultimediaController],
  providers: [MultimediaService, PrepararImagenService],
})
export class MultimediaModule {}
