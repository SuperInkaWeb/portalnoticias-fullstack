import { Module } from '@nestjs/common';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import {
  PublicoController,
  PortadaPublicaController,
} from './publico.controller';
import { PublicoService } from './publico.service';

@Module({
  imports: [BaseDatosModule],
  controllers: [PublicoController, PortadaPublicaController],
  providers: [PublicoService],
})
export class PublicoModule {}
