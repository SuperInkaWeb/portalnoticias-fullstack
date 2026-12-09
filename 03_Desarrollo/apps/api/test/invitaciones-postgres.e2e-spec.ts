import { INestApplication, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { UsuariosModule } from '../src/usuarios/usuarios.module';
import { Auth0AdministracionService } from '../src/usuarios/auth0-administracion.service';
import { AccesoService } from '../src/acceso/acceso.service';
import { PrismaService } from '../src/base-datos/prisma.service';
import { configurarApi } from '../src/configurar-api';

const suite = process.env.PRUEBAS_POSTGRES === '1' ? describe : describe.skip;
suite('Invitaciones individuales: proveedor simulado y PostgreSQL real', () => {
  let app: INestApplication<App>, prisma: PrismaService, acceso: AccesoService;
  const ids = [randomUUID(), randomUUID(), randomUUID()],
    creados: string[] = [];
  const issuer = 'https://invitaciones.invalid/',
    tokens = ids.map(() => randomUUID());
  const proveedor = {
    configuracion: jest.fn(() => ({
      disponible: true,
      pendientes: [] as string[],
    })),
    prepararIdentidad: jest.fn((id: string) =>
      Promise.resolve({
        emisor: issuer,
        sujeto: 'auth0|' + id,
        conexion: 'prueba',
      }),
    ),
    autorizarEntrada: jest.fn(async () => {}),
    enviarInvitacion: jest.fn(async () => {}),
  };
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [UsuariosModule] })
      .overrideProvider(Auth0AdministracionService)
      .useValue(proveedor)
      .compile();
    prisma = mod.get(PrismaService);
    acceso = mod.get(AccesoService);
    for (const [i, id] of ids.entries()) {
      const rol = await prisma.rol.findUniqueOrThrow({
        where: { codigo: ['superadmin', 'editor', 'supervisor'][i] },
      });
      await prisma.usuario.create({
        data: {
          id_usuario: id,
          id_rol: rol.id_rol,
          nombre_usuario: 'Prueba invitaciones',
          activo: true,
          identidades: {
            create: { emisor: issuer, sujeto: id, conexion: 'google-oauth2' },
          },
        },
      });
      await acceso.registrarSesion(issuer, id, tokens[i]);
    }
    app = mod.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const i = Number(req.header('x-cuenta'));
      if (req.header('x-cuenta') !== undefined && ids[i])
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: tokens[i],
            idTokenClaims: { iss: issuer, sub: ids[i] },
          },
        });
      next();
    });
    configurarApi(app);
    await app.init();
  });
  afterAll(async () => {
    const todos = [...ids, ...creados];
    await prisma.eventoHistorial.deleteMany({
      where: {
        OR: [
          { id_usuario_actor: { in: todos } },
          { id_elemento: { in: todos } },
        ],
      },
    });
    await prisma.sesionUsuario.deleteMany({
      where: { id_usuario: { in: todos } },
    });
    await prisma.identidadAcceso.deleteMany({
      where: { id_usuario: { in: todos } },
    });
    await prisma.invitacionUsuario.deleteMany({
      where: { id_usuario_admin: ids[0] },
    });
    await prisma.usuario.deleteMany({ where: { id_usuario: { in: todos } } });
    if (app) await app.close();
    else await prisma.$disconnect();
  });
  const dto = () => ({
    nombre_usuario: 'Persona invitada',
    correo: randomUUID() + '@example.test',
    rol: 'editor',
  });
  const post = (d: unknown) =>
    request(app.getHttpServer())
      .post('/api/usuarios/invitaciones')
      .set('x-cuenta', '0')
      .send(d);
  async function registrarCreado(correo: string) {
    const u = await prisma.usuario.findFirstOrThrow({ where: { correo } });
    creados.push(u.id_usuario);
    return u;
  }
  it('exige autenticación y solo permite Superadministrador', async () => {
    for (const ruta of ['/api/usuarios', '/api/usuarios/configuracion-alta']) {
      await request(app.getHttpServer()).get(ruta).expect(401);
      for (const i of [1, 2])
        await request(app.getHttpServer())
          .get(ruta)
          .set('x-cuenta', String(i))
          .expect(403);
    }
    await request(app.getHttpServer())
      .post('/api/usuarios/invitaciones')
      .set('x-cuenta', '1')
      .send(dto())
      .expect(403);
  });
  it('rechaza Superadministrador, correo inválido y campos no admitidos', async () => {
    await post({ ...dto(), rol: 'superadmin' }).expect(400);
    await post({ ...dto(), correo: 'incorrecto' }).expect(400);
    await post({ ...dto(), password: 'no-admitido' }).expect(400);
  });
  it('sin configuración no crea usuarios ni contacta al proveedor', async () => {
    const d = dto();
    proveedor.configuracion.mockReturnValueOnce({
      disponible: false,
      pendientes: ['AUTH0_M2M_CLIENT_ID'],
    });
    await post(d).expect(503);
    expect(await prisma.usuario.count({ where: { correo: d.correo } })).toBe(0);
    expect(proveedor.prepararIdentidad).not.toHaveBeenCalled();
  });
  it('invita, evita duplicados y activa únicamente con correo verificado', async () => {
    const d = dto();
    const r = await post({
      ...d,
      correo: ' ' + d.correo.toUpperCase() + ' ',
    }).expect(201);
    const u = await registrarCreado(d.correo);
    expect((r.body as { id_usuario: string }).id_usuario).toBe(u.id_usuario);
    expect(JSON.stringify(r.body)).not.toMatch(/password|token|ticket/i);
    await post({ ...d, correo: d.correo.toUpperCase() }).expect(409);
    await expect(
      acceso.registrarSesion(
        issuer,
        'auth0|' + u.id_usuario,
        randomUUID(),
        false,
      ),
    ).rejects.toThrow('Completa la invitación');
    expect(
      await prisma.sesionUsuario.count({ where: { id_usuario: u.id_usuario } }),
    ).toBe(0);
    const token = randomUUID();
    await acceso.registrarSesion(issuer, 'auth0|' + u.id_usuario, token, true);
    expect(
      (await acceso.consultarCuenta(issuer, 'auth0|' + u.id_usuario, token))
        .rol,
    ).toBe('editor');
    expect(
      (
        await prisma.invitacionUsuario.findUniqueOrThrow({
          where: { id_usuario: u.id_usuario },
        })
      ).estado,
    ).toBe('activada');
    await request(app.getHttpServer())
      .post('/api/usuarios/' + u.id_usuario + '/reenviar-invitacion')
      .set('x-cuenta', '0')
      .expect(409);
    const listado = await request(app.getHttpServer())
      .get('/api/usuarios?buscar=' + d.correo)
      .set('x-cuenta', '0')
      .expect(200);
    expect((listado.body as { total: number }).total).toBe(1);
    expect(JSON.stringify(listado.body)).not.toMatch(
      /sujeto|emisor|token_hash|id_operacion|ultimo_error/,
    );
  });
  it('conserva el pendiente ante fallo y reintenta sobre la misma identidad', async () => {
    const d = dto();
    proveedor.enviarInvitacion.mockRejectedValueOnce(
      new ServiceUnavailableException('Proveedor no disponible'),
    );
    await post(d).expect(503);
    const u = await registrarCreado(d.correo);
    expect(u.activo).toBe(false);
    expect(
      (
        await prisma.invitacionUsuario.findUniqueOrThrow({
          where: { id_usuario: u.id_usuario },
        })
      ).estado,
    ).toBe('error');
    await request(app.getHttpServer())
      .post('/api/usuarios/' + u.id_usuario + '/reenviar-invitacion')
      .set('x-cuenta', '0')
      .expect(201);
    expect(
      await prisma.identidadAcceso.count({
        where: { id_usuario: u.id_usuario },
      }),
    ).toBe(1);
    expect(await prisma.usuario.count({ where: { correo: d.correo } })).toBe(1);
    await prisma.invitacionUsuario.update({
      where: { id_usuario: u.id_usuario },
      data: { vence_en: new Date(Date.now() - 1000) },
    });
    await expect(
      acceso.registrarSesion(
        issuer,
        'auth0|' + u.id_usuario,
        randomUUID(),
        true,
      ),
    ).rejects.toThrow('Completa la invitación');
  });
  it('desactivar durante el envío impide reactivar la cuenta', async () => {
    const d = dto();
    proveedor.enviarInvitacion.mockImplementationOnce(async () => {
      const u = await prisma.usuario.findFirstOrThrow({
        where: { correo: d.correo },
      });
      await request(app.getHttpServer())
        .patch('/api/usuarios/' + u.id_usuario + '/desactivar')
        .set('x-cuenta', '0')
        .expect(200);
    });
    await post(d).expect(409);
    const u = await registrarCreado(d.correo);
    expect(u.activo).toBe(false);
    expect(
      (
        await prisma.invitacionUsuario.findUniqueOrThrow({
          where: { id_usuario: u.id_usuario },
        })
      ).estado,
    ).toBe('cancelada');
    await request(app.getHttpServer())
      .post('/api/usuarios/' + u.id_usuario + '/reenviar-invitacion')
      .set('x-cuenta', '0')
      .expect(409);
  });
});
