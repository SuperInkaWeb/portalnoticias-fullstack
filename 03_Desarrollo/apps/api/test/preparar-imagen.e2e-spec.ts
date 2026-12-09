import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import sharp from 'sharp';
import { AccesoService } from '../src/acceso/acceso.service';
import { MultimediaController } from '../src/multimedia/multimedia.controller';
import { MultimediaService } from '../src/multimedia/multimedia.service';
import { PrepararImagenService } from '../src/multimedia/preparar-imagen.service';
import { configurarApi } from '../src/configurar-api';

describe('Preparación de imágenes: HTTP y permisos', () => {
  let app: INestApplication<App>;
  let imagen: Buffer;
  const subir = jest.fn();
  const ruta = '/api/multimedia/imagenes/preparar';
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [MultimediaController],
      providers: [
        PrepararImagenService,
        { provide: MultimediaService, useValue: { subir } },
        {
          provide: AccesoService,
          useValue: {
            consultarCuenta: (_i: string, _s: string, rol: string) =>
              Promise.resolve({ id_usuario: 'prueba', rol }),
          },
        },
      ],
    }).compile();
    app = modulo.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const rol = req.header('x-rol-prueba');
      if (rol)
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: rol,
            idTokenClaims: { iss: 'https://prueba.example/', sub: 'prueba' },
          },
        });
      next();
    });
    configurarApi(app);
    await app.init();
    imagen = await sharp({
      create: { width: 1600, height: 1200, channels: 3, background: '#338877' },
    })
      .png()
      .toBuffer();
  });
  afterAll(async () => app.close());
  it('rechaza visitantes sin sesión', async () => {
    await request(app.getHttpServer()).post(ruta).expect(401);
  });
  it.each(['supervisor', 'superadmin'])('rechaza el perfil %s', async (rol) => {
    await request(app.getHttpServer())
      .post(ruta)
      .set('x-rol-prueba', rol)
      .expect(403);
  });
  it('devuelve una copia comprobable para el Editor sin guardar en Cloudinary', async () => {
    const r = await request(app.getHttpServer())
      .post(ruta)
      .set('x-rol-prueba', 'editor')
      .attach('archivo', imagen, {
        filename: 'prueba.png',
        contentType: 'image/png',
      })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const cuerpo = r.body as {
      contenido_base64: string;
      resultado: { tamano_bytes: number };
      decision: string;
    };
    const salida = Buffer.from(cuerpo.contenido_base64, 'base64');
    expect(salida.length).toBe(cuerpo.resultado.tamano_bytes);
    expect(salida).toEqual(imagen);
    expect(cuerpo.decision).toBe('original_liviano');
    expect(subir).not.toHaveBeenCalled();
  });
  it('rechaza originales mayores a 10 MB antes de procesarlos', async () => {
    await request(app.getHttpServer())
      .post(ruta)
      .set('x-rol-prueba', 'editor')
      .attach('archivo', Buffer.alloc(10_000_001), {
        filename: 'grande.png',
        contentType: 'image/png',
      })
      .expect(413);
  });
  it('rechaza archivos dañados y campos inesperados', async () => {
    await request(app.getHttpServer())
      .post(ruta)
      .set('x-rol-prueba', 'editor')
      .attach('archivo', Buffer.from('texto'), {
        filename: 'falsa.png',
        contentType: 'image/png',
      })
      .expect(400);
    await request(app.getHttpServer())
      .post(ruta)
      .set('x-rol-prueba', 'editor')
      .field('credito_origen', 'no corresponde a preparar')
      .attach('archivo', imagen, {
        filename: 'prueba.png',
        contentType: 'image/png',
      })
      .expect(400);
  });
});
