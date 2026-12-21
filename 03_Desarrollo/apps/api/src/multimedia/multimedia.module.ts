import { ConciliacionProceso } from './conciliacion.proceso';
import { Module } from '@nestjs/common';
import { AccesoModule } from '../acceso/acceso.module';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import { CloudinaryModule } from './cloudinary.module';
import { MultimediaController } from './multimedia.controller';
import { MultimediaService } from './multimedia.service';
import { CuotasService } from './cuotas.service';
import { AlmacenamientoController } from './almacenamiento.controller';
import { EntregaImagenService } from './entrega-imagen.service';
import { EntregaImagenController } from './entrega-imagen.controller';

@Module({
  imports: [AccesoModule, BaseDatosModule, CloudinaryModule],
  controllers: [
    MultimediaController,
    AlmacenamientoController,
    EntregaImagenController,
  ],
  providers: [
    ConciliacionProceso,
    MultimediaService,
    CuotasService,
    EntregaImagenService,
  ],
})
export class MultimediaModule {}
