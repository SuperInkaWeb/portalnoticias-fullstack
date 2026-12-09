import type { INestApplication } from '@nestjs/common';
import { static as archivosEstaticos } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { resolve } from 'node:path';

export function configurarFrontend(
  app: INestApplication,
  directorio = resolve(__dirname, '../../web/dist'),
) {
  app.use((error: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path !== '/api/auth/callback') return next(error);
    const denegado =
      typeof error === 'object' &&
      error !== null &&
      'error' in error &&
      error.error === 'access_denied';
    res.redirect(
      303,
      denegado ? '/?acceso=denegado#personal' : '/?acceso=error#personal',
    );
  });
  app.use(archivosEstaticos(directorio, { index: 'index.html', maxAge: 0 }));
}
