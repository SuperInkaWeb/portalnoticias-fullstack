import { PrivacidadImagenesInterceptor } from './multimedia/privacidad-imagenes.interceptor';
import { PrismaService } from './base-datos/prisma.service';
import {
  PayloadTooLargeException,
  ValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import { json } from 'express';
import type { NextFunction, Request, Response } from 'express';

export const MAXIMO_BORRADOR_BYTES = 2_000_000;

export function configurarApi(app: INestApplication): void {
  const configuracion = process.env.CORS_ORIGINS;
  const origenes =
    configuracion === undefined && process.env.NODE_ENV !== 'production'
      ? ['http://localhost:3000', 'http://127.0.0.1:3000']
      : (configuracion ?? '')
          .split(',')
          .map((origen) => origen.trim())
          .filter(Boolean);

  app.enableCors({
    origin: origenes,
    credentials: true,
  });

  const leerBorrador = json({ limit: MAXIMO_BORRADOR_BYTES });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const borrador =
      (req.method === 'POST' && req.path === '/api/noticias/borradores') ||
      (req.method === 'PATCH' &&
        /^\/api\/noticias\/[a-f0-9-]{36}\/borrador\/?$/i.test(req.path));
    const institucional = req.method === 'POST' && /^\/api\/administracion\/importacion-institucional\/(validar|importar)\/?$/.test(req.path);
    if (!borrador && !institucional) return next();
    leerBorrador(req, res, (error?: unknown) => {
      if (
        typeof error === 'object' &&
        error !== null &&
        'type' in error &&
        error.type === 'entity.too.large'
      ) {
        return next(
          new PayloadTooLargeException(
            institucional ? 'El manifiesto supera el máximo de 2 MB.' : 'El borrador supera el máximo de 2 MB por guardado. Reduce el contenido e intenta de nuevo.',
          ),
        );
      }
      next(error);
    });
  });

  app.useGlobalInterceptors(
    new PrivacidadImagenesInterceptor(app.get(PrismaService)),
  );
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
}
