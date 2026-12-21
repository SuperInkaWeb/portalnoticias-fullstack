import {
  Injectable,
  Logger,
  Module,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { AccesoModule } from '../acceso/acceso.module';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import { CloudinaryModule } from '../multimedia/cloudinary.module';
import { ArchivoBannerService } from './archivo-banner.service';
import {
  PublicidadController,
  PublicidadPublicaController,
} from './publicidad.controller';
import { PublicidadService } from './publicidad.service';

@Injectable()
class LimpiezaPublicidadProceso
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private reloj?: ReturnType<typeof setInterval>;
  private ejecutando = false;
  private readonly logger = new Logger(LimpiezaPublicidadProceso.name);
  constructor(private readonly publicidad: PublicidadService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    void this.ejecutar();
    this.reloj = setInterval(() => void this.ejecutar(), 60_000);
    this.reloj.unref();
  }

  onModuleDestroy() {
    if (this.reloj) clearInterval(this.reloj);
  }

  private async ejecutar() {
    if (this.ejecutando) return;
    this.ejecutando = true;
    try {
      await this.publicidad.limpiarPendientes();
    } catch {
      this.logger.warn('No se pudo procesar la limpieza publicitaria.');
    } finally {
      this.ejecutando = false;
    }
  }
}

@Module({
  imports: [AccesoModule, BaseDatosModule, CloudinaryModule],
  controllers: [PublicidadController, PublicidadPublicaController],
  providers: [
    PublicidadService,
    ArchivoBannerService,
    LimpiezaPublicidadProceso,
  ],
})
export class PublicidadModule {}
