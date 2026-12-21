import { PrismaService } from '../src/base-datos/prisma.service';
import {
  Body,
  Controller,
  INestApplication,
  Patch,
  Post,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { configurarApi, MAXIMO_BORRADOR_BYTES } from '../src/configurar-api';
const id = '11111111-1111-4111-8111-111111111111';
@Controller('api')
class CuerpoEditorialController {
  @Patch('noticias/:id/borrador')
  guardar(@Body() datos: { cuerpo_html: string }) {
    return { caracteres: datos.cuerpo_html.length };
  }
  @Post('noticias/borradores')
  crear(@Body() datos: { titulo: string }) {
    return { titulo: datos.titulo };
  }
  @Post('otra-ruta')
  otra() {
    return { ok: true };
  }
}
describe('Tamaño del cuerpo editorial', () => {
  let app: INestApplication<App>;
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      providers: [
        {
          provide: PrismaService,
          useValue: {
            recursoMultimedia: { findMany: jest.fn().mockResolvedValue([]) },
          },
        },
      ],
      controllers: [CuerpoEditorialController],
    }).compile();
    app = modulo.createNestApplication();
    configurarApi(app);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  it('acepta texto editorial que supera el límite JSON predeterminado', async () => {
    const cuerpo_html =
      '<p>' + 'Información de la comunidad. '.repeat(9000) + '</p>';
    await request(app.getHttpServer())
      .patch('/api/noticias/' + id + '/borrador')
      .send({ cuerpo_html })
      .expect(200)
      .expect({ caracteres: cuerpo_html.length });
  });
  it('acepta exactamente 2 MB de JSON y rechaza un byte adicional en español', async () => {
    const prefijo = '{"cuerpo_html":"';
    const sufijo = '"}';
    const exacto =
      prefijo +
      'a'.repeat(MAXIMO_BORRADOR_BYTES - Buffer.byteLength(prefijo + sufijo)) +
      sufijo;
    await request(app.getHttpServer())
      .patch('/api/noticias/' + id + '/borrador')
      .set('Content-Type', 'application/json')
      .send(exacto)
      .expect(200);
    const excedido =
      prefijo +
      'a'.repeat(
        MAXIMO_BORRADOR_BYTES - Buffer.byteLength(prefijo + sufijo) + 1,
      ) +
      sufijo;
    await request(app.getHttpServer())
      .patch('/api/noticias/' + id + '/borrador')
      .set('Content-Type', 'application/json')
      .send(excedido)
      .expect(413)
      .expect(({ body }: { body: { message: string } }) => {
        expect(body.message).toContain('2 MB');
      });
  });
  it('conserva el tamaño predeterminado en otras rutas y rechaza JSON mal formado', async () => {
    await request(app.getHttpServer())
      .post('/api/otra-ruta')
      .send({ texto: 'a'.repeat(200000) })
      .expect(413);
    await request(app.getHttpServer())
      .patch('/api/noticias/' + id + '/borrador')
      .set('Content-Type', 'application/json')
      .send('{invalido')
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/noticias/borradores')
      .send({ titulo: 'Nueva noticia' })
      .expect(201)
      .expect({ titulo: 'Nueva noticia' });
  });
});
