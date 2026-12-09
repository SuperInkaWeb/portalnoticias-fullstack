import { NestFactory } from '@nestjs/core';
import { CloudinaryModule } from './cloudinary.module';
import { CloudinaryService } from './cloudinary.service';

async function comprobar() {
  const contexto = await NestFactory.createApplicationContext(
    CloudinaryModule,
    {
      logger: false,
      abortOnError: false,
    },
  );

  try {
    const servicio = contexto.get(CloudinaryService);

    await servicio.comprobarConexion();

    console.log('Conexión con Cloudinary verificada.');
  } finally {
    await contexto.close();
  }
}

void comprobar().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'No se pudo completar la comprobación.',
  );

  process.exitCode = 1;
});
