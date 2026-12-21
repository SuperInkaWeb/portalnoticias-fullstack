import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { PrismaClient } from '../generado/prisma/client';
const { conexionNeon, validarRama } =
  require('../../scripts/destino-postgres.cjs') as {
    conexionNeon: (url: string, env: NodeJS.ProcessEnv) => string;
    validarRama: (env: string | undefined, rama: string | undefined) => void;
  };

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    config({ path: resolve(__dirname, '../../../../.env'), quiet: true });

    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
      throw new Error('Falta configurar DATABASE_URL para la API');
    }

    // La opción de arranque se aplica a cada conexión/reconexión del pool.
    // No altera la zona America/Lima usada por el negocio y la interfaz.
    if (process.env.RENDER)
      validarRama(process.env.APP_ENV, process.env.RENDER_GIT_BRANCH);
    const nube =
      process.env.RENDER ||
      process.env.APP_ENV === 'qa' ||
      process.env.APP_ENV === 'produccion';
    const conexion = new URL(
      nube ? conexionNeon(connectionString, process.env) : connectionString,
    );
    conexion.searchParams.set(
      'options',
      `${conexion.searchParams.get('options') ?? ''} -c timezone=UTC`.trim(),
    );
    super({ adapter: new PrismaPg({ connectionString: conexion.toString() }) });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
