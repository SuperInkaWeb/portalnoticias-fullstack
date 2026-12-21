import { PublicidadModule } from './publicidad/publicidad.module';
import { ConfiguracionModule } from './configuracion/configuracion.module';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { CatalogosModule } from './catalogos/catalogos.module';
import { AccesoModule } from './acceso/acceso.module';
import { NoticiasModule } from './noticias/noticias.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { MultimediaModule } from './multimedia/multimedia.module';
import { SupervisionModule } from './supervision/supervision.module';
import { PublicoModule } from './publico/publico.module';
import { PublicacionesModule } from './publicaciones/publicaciones.module';

@Module({
  imports: [
    CatalogosModule,
    AccesoModule,
    NoticiasModule,
    UsuariosModule,
    MultimediaModule,
    SupervisionModule,
    PublicoModule,
    PublicacionesModule,
    PublicidadModule,
    ConfiguracionModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
