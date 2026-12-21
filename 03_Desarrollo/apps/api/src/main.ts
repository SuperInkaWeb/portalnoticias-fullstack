import { NestFactory } from '@nestjs/core';
import { crearMiddlewareOidc } from './configurar-autenticacion';
import { AccesoService } from './acceso/acceso.service';
import { AppModule } from './app.module';
import { configurarApi } from './configurar-api';
import { configurarFrontend } from './configurar-frontend';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configurarApi(app);
  const acceso = app.get(AccesoService);
  app.use(crearMiddlewareOidc(acceso));
  configurarFrontend(app);
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
