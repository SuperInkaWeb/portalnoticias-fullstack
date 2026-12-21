import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { MultimediaService } from './multimedia.service';
@Injectable()
export class ConciliacionProceso
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private reloj?: ReturnType<typeof setInterval>;
  private ocupado = false;
  private readonly logger = new Logger(ConciliacionProceso.name);
  constructor(private readonly multimedia: MultimediaService) {}
  onApplicationBootstrap() {
    void this.ejecutar();
    this.reloj = setInterval(() => {
      void this.ejecutar();
    }, 60000);
    this.reloj.unref();
  }
  onModuleDestroy() {
    if (this.reloj) clearInterval(this.reloj);
  }
  private async ejecutar() {
    if (this.ocupado) return;
    this.ocupado = true;
    try {
      await this.multimedia.reconciliar();
    } catch {
      this.logger.warn(
        'No se completó la conciliación multimedia; las operaciones quedan pendientes para el siguiente ciclo.',
      );
    } finally {
      this.ocupado = false;
    }
  }
}
