import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request, Response } from 'express';
import request from 'supertest';
import { AccesoGuard } from '../src/acceso/acceso.guard';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { crearMiddlewareOidc } from '../src/configurar-autenticacion';
import { SolicitudesController } from '../src/supervision/solicitudes.controller';
import { SolicitudesService } from '../src/supervision/solicitudes.service';
import type { Prisma } from '../src/generado/prisma/client';

describe('Sondeo de notificaciones con middleware OIDC real', () => {
  let app: INestApplication;
  const inicio = Date.UTC(2026, 0, 1, 12);
  const minuto = 60000;
  const emisor = 'https://oidc-prueba.invalid/';
  const entorno = { ...process.env };
  let ultimaActividad: Date;
  let activo: boolean;
  const identidad = jest.fn();
  const vigencia = (where: Prisma.SesionUsuarioWhereInput) =>
    ultimaActividad > (where.ultima_actividad_en as { gt: Date }).gt &&
    ultimaActividad <= (where.ultima_actividad_en as { lte: Date }).lte;
  const contarSesion = jest.fn(
    ({ where }: { where: Prisma.SesionUsuarioWhereInput }) =>
      vigencia(where) ? 1 : 0,
  );
  const renovarSesion = jest.fn(
    ({
      where,
      data,
    }: {
      where: Prisma.SesionUsuarioWhereInput;
      data: { ultima_actividad_en: Date };
    }) => {
      if (!vigencia(where)) return { count: 0 };
      ultimaActividad = data.ultima_actividad_en;
      return { count: 1 };
    },
  );
  const contador = jest.fn().mockResolvedValue({ no_leidas: 2 });
  const marcar = jest.fn().mockResolvedValue({ actualizadas: 2, no_leidas: 0 });
  const token = [
    Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString(
      'base64url',
    ),
    Buffer.from(
      JSON.stringify({
        iss: emisor,
        sub: 'prueba',
        aud: 'cliente-prueba',
        exp: inicio / 1000 + 86400,
      }),
    ).toString('base64url'),
    'firma-sintetica',
  ].join('.');
  const api = () => request(app.getHttpServer());
  const en = (minutos: number) => jest.setSystemTime(inicio + minutos * minuto);
  const cookies = (r: { headers: Record<string, unknown> }) =>
    (r.headers['set-cookie'] ?? []) as string[];
  const cabecera = (r: { headers: Record<string, unknown> }) =>
    cookies(r)
      .map((c) => c.split(';')[0])
      .join('; ');

  beforeAll(async () => {
    Object.assign(process.env, {
      AUTH0_ISSUER_BASE_URL: emisor,
      AUTH0_CLIENT_ID: 'cliente-prueba',
      AUTH0_CLIENT_SECRET: 'secreto-sintetico',
      AUTH0_BASE_URL: 'http://localhost:3000',
      AUTH0_SESSION_SECRET: 'secreto-sintetico-de-pruebas-oidc',
    });
    const modulo = await Test.createTestingModule({
      controllers: [SolicitudesController],
      providers: [
        AccesoGuard,
        AccesoService,
        {
          provide: PrismaService,
          useValue: {
            identidadAcceso: { findUnique: identidad },
            sesionUsuario: { count: contarSesion, updateMany: renovarSesion },
          },
        },
        { provide: SolicitudesService, useValue: { contador, marcar } },
      ],
    }).compile();
    app = modulo.createNestApplication();
    app.use(crearMiddlewareOidc(modulo.get(AccesoService)));
    // Solo en el servidor sintético: simulamos una sesión que ya pasó el callback,
    // para que el SDK emita una cookie cifrada real sin contactar al proveedor.
    app.use(
      '/__prueba/sesion',
      (
        req: Request & { appSession: Record<string, unknown> },
        res: Response,
      ) => {
        req.appSession.id_token = token;
        if (req.query.fragmentada === '1')
          req.appSession.relleno = 'x'.repeat(9000);
        res.status(204).end();
      },
    );
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({
      doNotFake: [
        'nextTick',
        'setImmediate',
        'clearImmediate',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'performance',
        'hrtime',
        'queueMicrotask',
      ],
    });
    en(0);
    ultimaActividad = new Date(inicio);
    activo = true;
    identidad.mockImplementation(async () => ({
      id_identidad_acceso: 'identidad-prueba',
      id_usuario: 'editor-prueba',
      activa: true,
      usuario: {
        activo,
        actualizado_en: new Date(inicio - minuto),
        nombre_usuario: 'Editor de prueba',
        rol: { codigo: 'editor' },
      },
    }));
  });

  afterEach(() => jest.useRealTimers());
  afterAll(async () => {
    await app?.close();
    process.env = entorno;
  });

  it('29 sondeos consecutivos no renuevan cookie ni actividad y el minuto 30 rechaza la cookie original', async () => {
    const inicial = await api().get('/__prueba/sesion').expect(204);
    expect(cookies(inicial)).toHaveLength(1);
    const cookie = cabecera(inicial);
    for (let i = 1; i < 30; i++) {
      en(i);
      const r = await api()
        .get('/api/notificaciones/contador')
        .set('Cookie', cookie)
        .expect(200, { no_leidas: 2 });
      expect(cookies(r)).toEqual([]);
    }
    expect(ultimaActividad.getTime()).toBe(inicio);
    expect(contarSesion).toHaveBeenCalledTimes(29);
    expect(renovarSesion).not.toHaveBeenCalled();
    en(30);
    const vencida = await api()
      .get('/api/notificaciones/contador')
      .set('Cookie', cookie)
      .expect(401);
    expect(cookies(vencida)).toEqual([]);
    // El propio SDK rechaza la cookie vencida antes de consultar la sesión interna.
    expect(contarSesion).toHaveBeenCalledTimes(29);
    expect(contador).toHaveBeenCalledTimes(29);
  });

  it('las acciones legítimas renuevan la cookie y la actividad; el sondeo conserva el nuevo vencimiento', async () => {
    const cookieInicial = cabecera(
      await api().get('/__prueba/sesion').expect(204),
    );
    en(25);
    const r = await api()
      .post('/api/notificaciones/marcar-todas')
      .set('Cookie', cookieInicial)
      .expect(201);
    expect(cookies(r)).toHaveLength(1);
    const renovada = cabecera(r);
    expect(renovada).not.toBe(cookieInicial);
    expect(ultimaActividad.getTime()).toBe(inicio + 25 * minuto);
    en(31);
    await api()
      .get('/api/notificaciones/contador')
      .set('Cookie', cookieInicial)
      .expect(401);
    en(54);
    const sondeo = await api()
      .get('/api/notificaciones/contador/')
      .set('Cookie', renovada)
      .expect(200);
    expect(cookies(sondeo)).toEqual([]);
    en(55);
    await api()
      .get('/api/notificaciones/contador')
      .set('Cookie', renovada)
      .expect(401);
    expect(renovarSesion).toHaveBeenCalledTimes(1);
  });

  it('protege también las cookies fragmentadas, las peticiones HEAD y las cuentas desactivadas', async () => {
    const inicial = await api()
      .get('/__prueba/sesion?fragmentada=1')
      .expect(204);
    expect(cookies(inicial).length).toBeGreaterThan(1);
    const cookie = cabecera(inicial);
    en(1);
    const r = await api()
      .head('/API/NOTIFICACIONES/CONTADOR')
      .set('Cookie', cookie)
      .expect(200);
    expect(cookies(r)).toEqual([]);
    activo = false;
    const denegada = await api()
      .get('/api/notificaciones/contador')
      .set('Cookie', cookie)
      .expect(403);
    expect(cookies(denegada)).toEqual([]);
    expect(renovarSesion).not.toHaveBeenCalled();
    expect(contador).toHaveBeenCalledTimes(1);
  });

  it('rechaza una sesión interna inactiva aunque la cookie todavía sea válida', async () => {
    en(20);
    const cookie = cabecera(await api().get('/__prueba/sesion').expect(204));
    en(30);
    const vencida = await api()
      .get('/api/notificaciones/contador')
      .set('Cookie', cookie)
      .expect(401);
    expect(cookies(vencida)).toEqual([]);
    expect(contarSesion).toHaveBeenCalledTimes(1);
    expect(renovarSesion).not.toHaveBeenCalled();
    expect(contador).not.toHaveBeenCalled();
  });
});
