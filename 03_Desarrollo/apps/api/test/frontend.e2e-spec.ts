import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configurarFrontend } from '../src/configurar-frontend';

@Controller('api/prueba-frontend')
class PruebaFrontendController {
  @Get()
  consultar() {
    return { estado: 'ok' };
  }
}

describe('Frontend servido por la API', () => {
  let app: INestApplication<App>;
  let directorio: string;

  beforeAll(async () => {
    directorio = mkdtempSync(join(tmpdir(), 'portal-frontend-'));
    mkdirSync(join(directorio, 'assets'));
    writeFileSync(
      join(directorio, 'index.html'),
      '<title>Acceso del personal</title><script src="/assets/app.js"></script>',
    );
    writeFileSync(
      join(directorio, 'assets', 'app.js'),
      '/* prueba de entrega de archivos */',
    );
    const modulo = await Test.createTestingModule({
      controllers: [PruebaFrontendController],
    }).compile();
    app = modulo.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.path === '/api/auth/callback')
        return next({ error: req.query.error });
      next();
    });
    configurarFrontend(app, directorio);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    rmSync(directorio, { recursive: true, force: true });
  });

  it('entrega el frontend compilado desde la raíz', async () => {
    await request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Content-Type', /html/)
      .expect(({ text }) => {
        expect(text).toContain('Acceso del personal');
        expect(text).toContain('/assets/');
      });
  });
  it('conserva las rutas de la API', async () => {
    await request(app.getHttpServer())
      .get('/api/prueba-frontend')
      .expect(200)
      .expect({ estado: 'ok' });
  });
  it('entrega los archivos de la aplicación web', async () => {
    await request(app.getHttpServer()).get('/assets/app.js').expect(200);
  });
  it.each([
    ['access_denied', '/?acceso=denegado#personal'],
    ['invalid_request', '/?acceso=error#personal'],
  ])(
    'presenta una salida visual para el error de callback %s',
    async (error, direccion) => {
      await request(app.getHttpServer())
        .get('/api/auth/callback?error=' + error)
        .expect(303)
        .expect('Location', direccion);
    },
  );
});
