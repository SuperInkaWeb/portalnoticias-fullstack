import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { PublicacionesService } from './publicaciones.service';

@Injectable()
export class PublicacionesProceso
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(PublicacionesProceso.name);
  private temporizador?: ReturnType<typeof setInterval>;
  private enCurso: Promise<void> | null = null;
  private detenido = false;

  constructor(private readonly publicaciones: PublicacionesService) {}

  onApplicationBootstrap() {
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.PUBLICACIONES_AUTOMATICAS === 'false'
    )
      return;
    this.iniciarCiclo();
    this.temporizador = setInterval(() => this.iniciarCiclo(), 30_000);
    this.temporizador.unref();
  }

  private iniciarCiclo() {
    if (this.detenido || this.enCurso) return;
    this.enCurso = this.publicaciones
      .ejecutarCiclo()
      .then((r) => {
        if (
          r.publicadas ||
          r.expiradas ||
          r.canceladas ||
          r.retiradas ||
          r.errores
        )
          this.logger.log(JSON.stringify(r));
      })
      .catch(() =>
        this.logger.error(
          'No se pudo completar el ciclo de publicaciones y caducidad. Se reintentará en el siguiente ciclo.',
        ),
      )
      .finally(() => {
        this.enCurso = null;
      });
  }

  async onModuleDestroy() {
    this.detenido = true;
    if (this.temporizador) clearInterval(this.temporizador);
    await this.enCurso;
  }
}
