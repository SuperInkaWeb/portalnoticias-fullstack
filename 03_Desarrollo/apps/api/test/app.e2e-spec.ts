import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from '../src/base-datos/prisma.service';
import { CatalogosService } from '../src/catalogos/catalogos.service';
import { configurarApi } from '../src/configurar-api';

const seccion = {
  id_seccion: '9ef43767-96f9-4898-bd0e-e2619043fdde',
  nombre_seccion: 'Cultura pop y entretenimiento',
  orden: 1,
};

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  const origen = 'http://localhost:5173';
  const listarSecciones = jest.fn().mockResolvedValue([seccion]);

  beforeEach(async () => {
    listarSecciones.mockClear();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(CatalogosService)
      .useValue({ listarSecciones })
      .compile();

    app = moduleFixture.createNestApplication();
    const original = process.env.CORS_ORIGINS;
    process.env.CORS_ORIGINS = origen;
    try {
      configurarApi(app);
    } finally {
      if (original === undefined) delete process.env.CORS_ORIGINS;
      else process.env.CORS_ORIGINS = original;
    }
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('devuelve las secciones y transmite el límite al servicio', async () => {
    await request(app.getHttpServer())
      .get('/api/catalogos/secciones?limite=1')
      .expect(200)
      .expect([seccion]);

    expect(listarSecciones).toHaveBeenCalledWith(1);
  });

  it.each(['limite=0', 'limite=1&limite=2', 'campo_extra=1'])(
    'devuelve HTTP 400 para la consulta %s',
    async (query) => {
      await request(app.getHttpServer())
        .get('/api/catalogos/secciones?' + query)
        .expect(400)
        .expect(({ text }) => {
          expect(JSON.parse(text)).toMatchObject({
            statusCode: 400,
            error: 'Bad Request',
            message: [
              query === 'campo_extra=1'
                ? 'property campo_extra should not exist'
                : 'limite debe ser un entero entre 1 y 100',
            ],
          });
        });

      expect(listarSecciones).not.toHaveBeenCalled();
    },
  );

  it('permite CORS para un origen configurado y omite el permiso para otros', async () => {
    await request(app.getHttpServer())
      .options('/api/catalogos/secciones')
      .set('Origin', origen)
      .set('Access-Control-Request-Method', 'GET')
      .expect(204)
      .expect('Access-Control-Allow-Origin', origen)
      .expect('Access-Control-Allow-Credentials', 'true');

    const response = await request(app.getHttpServer())
      .get('/api/catalogos/secciones')
      .set('Origin', 'https://otro.example')
      .expect(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  afterEach(async () => {
    await app.close();
  });
});
