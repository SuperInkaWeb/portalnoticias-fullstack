import {
  Controller,
  Get,
  INestApplication,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AccesoModule } from '../src/acceso/acceso.module';
import { RequierePermiso } from '../src/acceso/acceso.guard';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';

@Controller('pruebas/permisos')
class PermisosPruebaController {
  @Get('edicion')
  @RequierePermiso('editar_noticias_propias')
  editar() {
    return {};
  }

  @Get('revision')
  @RequierePermiso('resolver_revision')
  revisar() {
    return {};
  }

  @Get('administracion')
  @RequierePermiso('gestionar_usuarios')
  administrar() {
    return {};
  }
}

describe('Autorización del portal (e2e)', () => {
  let app: INestApplication<App>;
  const consultarCuenta = jest.fn();

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [AccesoModule],
      controllers: [PermisosPruebaController],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(AccesoService)
      .useValue({ consultarCuenta })
      .compile();

    app = modulo.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      // Identidad simulada únicamente en el servidor de pruebas.
      const token = req.header('x-sesion-prueba');
      if (token) {
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: token,
            idTokenClaims: {
              iss: 'https://prueba.example/',
              sub: 'identidad-prueba',
            },
          },
        });
      }
      next();
    });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ['editor', 200, 403, 403],
    ['supervisor', 403, 200, 403],
    ['superadmin', 403, 200, 200],
    ['desconocido', 403, 403, 403],
  ])(
    'aplica la matriz para %s',
    async (rol, edicion, revision, administracion) => {
      consultarCuenta.mockResolvedValue({ rol, nombre: 'Personal de prueba' });
      for (const [ruta, estado] of Object.entries({
        edicion,
        revision,
        administracion,
      })) {
        await request(app.getHttpServer())
          .get('/pruebas/permisos/' + ruta)
          .set('x-sesion-prueba', 'vigente')
          .expect(estado);
      }
    },
  );

  it('devuelve 401 sin una sesión', async () => {
    await request(app.getHttpServer())
      .get('/pruebas/permisos/edicion')
      .expect(401);
    await request(app.getHttpServer()).get('/api/auth/sesion').expect(401);
  });

  it('devuelve 401 si la sesión perdió vigencia', async () => {
    consultarCuenta.mockRejectedValueOnce(new UnauthorizedException());
    await request(app.getHttpServer())
      .get('/pruebas/permisos/edicion')
      .set('x-sesion-prueba', 'vencida')
      .expect(401);
  });

  it('devuelve el rol interno en la ruta de sesión', async () => {
    consultarCuenta.mockResolvedValue({
      rol: 'editor',
      nombre: 'Personal de prueba',
    });
    await request(app.getHttpServer())
      .get('/api/auth/sesion')
      .set('x-sesion-prueba', 'vigente')
      .expect(200)
      .expect({
        autenticado: true,
        rol: 'editor',
        nombre: 'Personal de prueba',
      });
  });
});
