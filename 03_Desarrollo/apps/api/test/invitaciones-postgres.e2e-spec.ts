import { ConflictException, INestApplication, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { UsuariosModule } from '../src/usuarios/usuarios.module';
import { AltaIdentidadNoIniciada, Auth0AdministracionService } from '../src/usuarios/auth0-administracion.service';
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
  const tokenAdminAlterno = randomUUID();
  const correosIniciales = new Map<string, string[]>();
  const proveedor = {
    configuracion: jest.fn(() => ({
      disponible: true,
      pendientes: [] as string[],
    })),
    prepararIdentidad: jest.fn((id: string, correo: string) => {
      const correos = correosIniciales.get(id) ?? [];
      if (!correos.includes(correo)) correos.push(correo);
      correosIniciales.set(id, correos);
      const indice = correos.indexOf(correo);
      return Promise.resolve({
        emisor: issuer,
        sujeto: 'auth0|' + id + (indice === 0 ? '' : indice === 1 ? '-nuevo' : '-nuevo-' + indice),
        conexion: 'prueba',
      });
    }),
    comprobarCorreoDisponibleEnConexion: jest.fn(async (_correo: string) => {}),
    retirarCorreo: jest.fn(async (_id: string, _correo: string) => {}),
    eliminarIdentidadesInvitacion: jest.fn(async (_id: string, _correo: string, _identidades: unknown[]) => {}),
    comprobarAprovisionamientoLocal: jest.fn(async (_id: string, _correo: string, _identidades: unknown[]) => ({ correoAjeno: false })),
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
    await acceso.registrarSesion(issuer, ids[0], tokenAdminAlterno);
    app = mod.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const i = Number(req.header('x-cuenta'));
      if (req.header('x-cuenta') !== undefined && ids[i])
        Object.assign(req, {
          oidc: {
            isAuthenticated: () => true,
            idToken: i === 0 && req.header('x-sesion-alterna') === '1' ? tokenAdminAlterno : tokens[i],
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
  it('filtra, cancela y elimina solo una invitación inicial; permite reutilizar su correo tras un fallo del proveedor', async () => {
    const d = dto();
    await post(d).expect(201);
    const u = await registrarCreado(d.correo);
    const api = request(app.getHttpServer());
    const ruta = '/api/usuarios/' + u.id_usuario;
    const borrar = () => api.delete(ruta + '/invitacion').set('x-cuenta','0').send({ confirmacion: 'ELIMINAR INVITACIÓN' });
    await borrar().expect(409);
    await api.get('/api/usuarios?perfil=editor&acceso=pendientes&buscar=' + d.correo).set('x-cuenta','0').expect(200).expect(r => expect(r.body.total).toBe(1));
    await api.get('/api/usuarios?perfil=supervisor&acceso=pendientes&buscar=' + d.correo).set('x-cuenta','0').expect(200).expect(r => expect(r.body.total).toBe(0));
    await api.post(ruta + '/cancelar-invitacion').set('x-cuenta','0').expect(201);
    await api.get('/api/usuarios?acceso=canceladas&buscar=' + d.correo).set('x-cuenta','0').expect(200).expect(r => expect(r.body.total).toBe(1));
    await api.delete(ruta + '/invitacion').set('x-cuenta','1').send({ confirmacion: 'ELIMINAR INVITACIÓN' }).expect(403);
    proveedor.eliminarIdentidadesInvitacion.mockRejectedValueOnce(new ServiceUnavailableException('Proveedor no disponible'));
    const fallo = await borrar();
    expect({ status: fallo.status, mensaje: fallo.body.message }).toEqual({ status: 503, mensaje: 'Proveedor no disponible' });
    expect(await prisma.usuario.findUnique({ where: { id_usuario: u.id_usuario } })).not.toBeNull();
    await borrar().expect(200);
    expect(await prisma.usuario.findUnique({ where: { id_usuario: u.id_usuario } })).toBeNull();
    const tokenAnterior = randomUUID();
    await acceso.registrarSesion(issuer, 'auth0|' + u.id_usuario, tokenAnterior, true);
    await expect(acceso.consultarCuenta(issuer, 'auth0|' + u.id_usuario, tokenAnterior)).rejects.toThrow();
    await post(d).expect(201);
    const nueva = await registrarCreado(d.correo);
    expect(nueva.id_usuario).not.toBe(u.id_usuario);
    await acceso.registrarSesion(issuer, 'auth0|' + nueva.id_usuario, randomUUID(), true);
    await api.delete('/api/usuarios/' + nueva.id_usuario + '/invitacion').set('x-cuenta','0').send({ confirmacion: 'ELIMINAR INVITACIÓN' }).expect(409);
  });
  it('elimina solo en SUPERINKA una invitación fallida y cancelada cuyo correo pertenece a otra identidad', async () => {
    const d = dto();
    proveedor.prepararIdentidad.mockRejectedValueOnce(new AltaIdentidadNoIniciada('Correo externo ocupado'));
    await post(d).expect(409);
    const u = await registrarCreado(d.correo);
    const api = request(app.getHttpServer());
    const ruta = '/api/usuarios/' + u.id_usuario;
    const borrar = (rol = '0', confirmacion = 'ELIMINAR SOLO EN SUPERINKA') =>
      api.delete(ruta + '/invitacion-local').set('x-cuenta', rol).send({ confirmacion });
    await borrar().expect(409);
    await api.post(ruta + '/cancelar-invitacion').set('x-cuenta', '0').expect(201);
    await borrar('1').expect(403);
    await borrar('2').expect(403);
    await borrar('0', 'ELIMINAR INVITACIÓN').expect(400);
    const escrituras = [proveedor.prepararIdentidad, proveedor.retirarCorreo, proveedor.eliminarIdentidadesInvitacion, proveedor.autorizarEntrada, proveedor.enviarInvitacion];
    const antes = escrituras.map(fn => fn.mock.calls.length);
    proveedor.comprobarAprovisionamientoLocal.mockResolvedValueOnce({ correoAjeno: true });
    await borrar().expect(200).expect(r => expect(r.body.mensaje).toContain('su cuenta de Auth0 no cambia'));
    expect(escrituras.map(fn => fn.mock.calls.length)).toEqual(antes);
    expect(await prisma.usuario.findUnique({ where: { id_usuario: u.id_usuario } })).toBeNull();
    expect(await prisma.eventoHistorial.findFirst({ where: { id_elemento: u.id_usuario, accion: 'invitacion_creada' } })).not.toBeNull();
    expect(await prisma.eventoHistorial.findFirst({ where: { id_elemento: u.id_usuario, accion: 'invitacion_eliminada_solo_superinka' } })).toMatchObject({
      id_usuario_actor: ids[0], detalle: expect.objectContaining({ auth0_modificado: false, correo_ajeno_en_auth0: true }),
    });
    proveedor.comprobarCorreoDisponibleEnConexion.mockRejectedValueOnce(new ConflictException('Correo ocupado en la conexión propia'));
    await post(d).expect(409);
    expect(await prisma.usuario.count({ where: { correo: d.correo } })).toBe(0);
    await post(d).expect(201);
    await registrarCreado(d.correo);
  });

  it('protege la eliminación local ante dependencias, incertidumbre y solicitudes concurrentes', async () => {
    const d = dto();
    await post(d).expect(201);
    const u = await registrarCreado(d.correo);
    const api = request(app.getHttpServer());
    const ruta = '/api/usuarios/' + u.id_usuario;
    const borrar = () => api.delete(ruta + '/invitacion-local').set('x-cuenta', '0').send({ confirmacion: 'ELIMINAR SOLO EN SUPERINKA' });
    await api.post(ruta + '/cancelar-invitacion').set('x-cuenta','0').expect(201);
    await prisma.usuario.update({ where: { id_usuario: u.id_usuario }, data: { id_supervisor: ids[2] } });
    await borrar().expect(409);
    await prisma.usuario.update({ where: { id_usuario: u.id_usuario }, data: { id_supervisor: null } });
    await prisma.identidadAcceso.updateMany({ where: { id_usuario: u.id_usuario }, data: { activa: true } });
    await borrar().expect(409);
    await prisma.identidadAcceso.updateMany({ where: { id_usuario: u.id_usuario }, data: { activa: false } });
    await prisma.cuotaMultimedia.update({ where: { id_usuario: u.id_usuario }, data: { limite_bytes: 1n } });
    await borrar().expect(409);
    await prisma.cuotaMultimedia.update({ where: { id_usuario: u.id_usuario }, data: { limite_bytes: 100000000n } });
    const solicitud = await prisma.eventoHistorial.create({ data: {
      id_usuario_actor: ids[0], origen: 'usuario', accion: 'solicitud_dato_usuario',
      elemento_tipo: 'solicitud_dato_usuario', id_elemento: randomUUID(),
      detalle: { usuario: u.id_usuario, tipo: 'nombre', valor: 'Prueba' },
    } });
    await borrar().expect(409);
    await prisma.eventoHistorial.delete({ where: { id_evento_historial: solicitud.id_evento_historial } });
    proveedor.comprobarAprovisionamientoLocal.mockRejectedValueOnce(new ServiceUnavailableException('Aprovisionamiento incierto'));
    await borrar().expect(503);
    expect(await prisma.usuario.findUnique({ where: { id_usuario: u.id_usuario } })).not.toBeNull();
    const resultados = await Promise.all([borrar(), borrar().set('x-sesion-alterna', '1')]);
    expect(resultados.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.eventoHistorial.count({ where: { id_elemento: u.id_usuario, accion: 'invitacion_eliminada_solo_superinka' } })).toBe(1);
  });

  it.each(['sin reintento', 'rechazo previo', 'vinculación posterior'])('conserva el intento de alta de resultado desconocido (%s) tras cancelaciones y consultas ajenas', async (reintento) => {
    const d = dto();
    proveedor.prepararIdentidad.mockRejectedValueOnce(new ServiceUnavailableException('Resultado del alta desconocido'));
    await post(d).expect(503);
    const u = await registrarCreado(d.correo);
    const api = request(app.getHttpServer());
    const ruta = '/api/usuarios/' + u.id_usuario;
    const borrar = () => api.delete(ruta + '/invitacion-local').set('x-cuenta','0').send({ confirmacion: 'ELIMINAR SOLO EN SUPERINKA' });
    const evidencias = () => prisma.eventoHistorial.findMany({ where: { id_elemento: u.id_usuario, accion: 'invitacion_aprovisionamiento' }, select: { detalle: true } });
    const iniciales = await evidencias();
    expect(iniciales).toHaveLength(1);
    expect(iniciales[0].detalle).toMatchObject({ resultado: 'iniciado' });
    if (reintento === 'rechazo previo')
      proveedor.prepararIdentidad.mockRejectedValueOnce(new AltaIdentidadNoIniciada('Correo externo ocupado'));
    if (reintento !== 'sin reintento')
      await api.post(ruta + '/reenviar-invitacion').set('x-cuenta','0').expect(reintento === 'rechazo previo' ? 409 : 201);

    if (reintento !== 'sin reintento') {
      proveedor.retirarCorreo.mockRejectedValueOnce(new ServiceUnavailableException('Auth0 no disponible'));
      await api.post(ruta + '/cancelar-invitacion').set('x-cuenta','0').expect(503);
      await borrar().expect(409);
    }
    await api.post(ruta + '/cancelar-invitacion').set('x-cuenta','0').expect(201);
    await api.post(ruta + '/cancelar-invitacion').set('x-cuenta','0').expect(201);
    expect(await prisma.invitacionUsuario.findUnique({ where: { id_usuario: u.id_usuario } })).toMatchObject({ estado: 'cancelada', ultimo_error: null, intentos: reintento === 'sin reintento' ? 1 : 2 });
    expect(await evidencias()).toHaveLength(reintento === 'sin reintento' ? 1 : 3);
    // El proveedor podría informar una cuenta ajena, aunque la creación
    // anterior siga sin confirmarse. La comprobación local debe rechazar antes
    // de usar esa consulta como posible evidencia.
    proveedor.comprobarAprovisionamientoLocal.mockResolvedValue({ correoAjeno: true });
    try {
      const consultas = proveedor.comprobarAprovisionamientoLocal.mock.calls.length;
      const escrituras = proveedor.eliminarIdentidadesInvitacion.mock.calls.length;
      const resultados = await Promise.all([borrar(), borrar().set('x-sesion-alterna', '1')]);
      expect(resultados.map(r => r.status)).toEqual([409, 409]);
      expect(resultados[0].body.message).toContain('sin evidencia concluyente');
      expect(proveedor.comprobarAprovisionamientoLocal.mock.calls.length).toBe(consultas);
      expect(proveedor.eliminarIdentidadesInvitacion.mock.calls.length).toBe(escrituras);
      expect(await prisma.usuario.findUnique({ where: { id_usuario: u.id_usuario } })).not.toBeNull();
      expect(await prisma.eventoHistorial.count({ where: { id_elemento: u.id_usuario, accion: 'invitacion_eliminada_solo_superinka' } })).toBe(0);
    } finally {
      proveedor.comprobarAprovisionamientoLocal.mockResolvedValue({ correoAjeno: false });
    }
  });

  it('admite un envío histórico concluido con identidad comprobable y bloquea un intento histórico adicional sin acreditar', async () => {
    const api = request(app.getHttpServer());
    for (const intentos of [1, 2]) {
      const d = dto();
      await post(d).expect(201);
      const u = await registrarCreado(d.correo);
      const ruta = '/api/usuarios/' + u.id_usuario;
      await api.post(ruta + '/cancelar-invitacion').set('x-cuenta','0').expect(201);
      // Simula registros existentes antes del nuevo historial por intento.
      await prisma.eventoHistorial.deleteMany({ where: { id_elemento: u.id_usuario, accion: 'invitacion_aprovisionamiento' } });
      const enviado = await prisma.eventoHistorial.findFirstOrThrow({ where: { id_elemento: u.id_usuario, accion: 'invitacion_enviada' } });
      await prisma.eventoHistorial.update({ where: { id_evento_historial: enviado.id_evento_historial }, data: { detalle: {} } });
      await prisma.invitacionUsuario.update({ where: { id_usuario: u.id_usuario }, data: { intentos } });
      await api.delete(ruta + '/invitacion-local').set('x-cuenta','0').send({ confirmacion: 'ELIMINAR SOLO EN SUPERINKA' }).expect(intentos === 1 ? 200 : 409);
      expect(await prisma.usuario.count({ where: { id_usuario: u.id_usuario } })).toBe(intentos === 1 ? 0 : 1);
    }
  });

  it('impide eliminar localmente una cuenta activada y una cancelación con aprovisionamiento incierto', async () => {
    const d = dto();
    await post(d).expect(201);
    const u = await registrarCreado(d.correo);
    await acceso.registrarSesion(issuer, 'auth0|' + u.id_usuario, randomUUID(), true);
    const api = request(app.getHttpServer());
    const eliminar = (id: string) => api.delete('/api/usuarios/' + id + '/invitacion-local').set('x-cuenta', '0').send({ confirmacion: 'ELIMINAR SOLO EN SUPERINKA' });
    await eliminar(u.id_usuario).expect(409);
    const otro = dto();
    await post(otro).expect(201);
    const v = await registrarCreado(otro.correo);
    await prisma.invitacionUsuario.update({ where: { id_usuario: v.id_usuario }, data: { estado: 'preparando', id_operacion: randomUUID(), procesando_hasta: new Date(0) } });
    await api.post('/api/usuarios/' + v.id_usuario + '/cancelar-invitacion').set('x-cuenta','0').expect(201);
    await eliminar(v.id_usuario).expect(409);
    expect(await prisma.usuario.findUnique({ where: { id_usuario: v.id_usuario } })).not.toBeNull();
  });

  it('permite la eliminación de una invitación sin intentos sin consultar Auth0, pero bloquea intentos sin evidencia', async () => {
    const rol = await prisma.rol.findUniqueOrThrow({ where: { codigo: 'editor' } });
    const api = request(app.getHttpServer());
    const crear = async (intentos: number) => {
      const u = await prisma.usuario.create({ data: {
        id_rol: rol.id_rol, nombre_usuario: 'Invitación local de prueba',
        correo: dto().correo, activo: false,
        invitacion: { create: { id_usuario_admin: ids[0], estado: 'cancelada', intentos } },
      } });
      creados.push(u.id_usuario);
      await prisma.eventoHistorial.create({ data: {
        id_usuario_actor: ids[0], origen: 'usuario', accion: 'invitacion_creada', elemento_tipo: 'usuario', id_elemento: u.id_usuario,
      } });
      return u;
    };
    const eliminar = (id: string) => api.delete('/api/usuarios/' + id + '/invitacion-local').set('x-cuenta', '0').send({ confirmacion: 'ELIMINAR SOLO EN SUPERINKA' });
    const sinIntentos = await crear(0);
    const llamadas = proveedor.comprobarAprovisionamientoLocal.mock.calls.length;
    await eliminar(sinIntentos.id_usuario).expect(200);
    expect(proveedor.comprobarAprovisionamientoLocal.mock.calls.length).toBe(llamadas);
    const incierta = await crear(1);
    await eliminar(incierta.id_usuario).expect(409);
    expect(await prisma.usuario.findUnique({ where: { id_usuario: incierta.id_usuario } })).not.toBeNull();
  });

  it('consulta el perfil propio de cada rol e impide la autosolicitud administrativa', async () => {
    const api = request(app.getHttpServer());
    for (const [i, codigo] of ['superadmin','editor','supervisor'].entries()) {
      await api.get('/api/usuarios/mi-perfil').set('x-cuenta',String(i)).expect(200)
        .expect(r => expect(r.body).toMatchObject({ activo: true, rol: { codigo } }));
    }
    await api.get('/api/usuarios/mi-perfil').expect(401);
    await api.post('/api/usuarios/solicitudes-datos').set('x-cuenta','0').send({ tipo:'nombre', valor:'Otro nombre' }).expect(403);
  });
  it('consulta pasiva de cuenta valida la sesión sin renovar su actividad', async () => {
    const donde = { id_usuario: ids[0], revocada_en: null, token_hash: createHash('sha256').update(tokens[0]).digest('hex') };
    const anterior = await prisma.sesionUsuario.findFirstOrThrow({ where: donde });
    await acceso.consultarCuenta(issuer, ids[0], tokens[0], false);
    const posterior = await prisma.sesionUsuario.findFirstOrThrow({ where: donde });
    expect(posterior.ultima_actividad_en).toEqual(anterior.ultima_actividad_en);
  });
  it('rechaza Superadministrador, correo inválido y campos no admitidos', async () => {
    await post({ ...dto(), rol: 'superadmin' }).expect(400);
    await post({ ...dto(), correo: 'incorrecto' }).expect(400);
    await post({ ...dto(), password: 'no-admitido' }).expect(400);
  });
  it('sin configuración no crea usuarios ni contacta al proveedor', async () => {
    proveedor.prepararIdentidad.mockClear();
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
  it('edita invitaciones, cancela el acceso anterior y exige verificar el nuevo correo', async () => {
    const datos = dto(); await post(datos).expect(201); const u = await registrarCreado(datos.correo);
    const nuevo = randomUUID() + '@example.test';
    const ruta = '/api/usuarios/' + u.id_usuario + '/invitacion';
    const cambio = { nombre_usuario: 'Nombre corregido', correo: nuevo, id_supervisor: ids[2] };
    await request(app.getHttpServer()).patch(ruta).set('x-cuenta', '1').send(cambio).expect(403);
    await request(app.getHttpServer()).patch(ruta).set('x-cuenta', '0').send(cambio).expect(200);
    expect(proveedor.retirarCorreo).toHaveBeenCalledWith(u.id_usuario, datos.correo);
    expect(await prisma.usuario.findUnique({ where: { id_usuario: u.id_usuario } })).toMatchObject({ correo: nuevo, nombre_usuario: 'Nombre corregido', id_supervisor: ids[2] });
    expect(await prisma.identidadAcceso.findFirst({ where: { sujeto: 'auth0|' + u.id_usuario } })).toMatchObject({ activa: false });
    await expect(acceso.registrarSesion(issuer, 'auth0|' + u.id_usuario + '-nuevo', randomUUID(), true, datos.correo)).rejects.toThrow('Completa la invitación');
    await acceso.registrarSesion(issuer, 'auth0|' + u.id_usuario + '-nuevo', randomUUID(), true, nuevo);
    expect(await prisma.invitacionUsuario.findUnique({ where: { id_usuario: u.id_usuario } })).toMatchObject({ estado: 'activada' });
  });
  it('rechaza duplicados, permite cancelar y conserva el retiro pendiente ante un fallo del proveedor', async () => {
    const datos = dto(); await post(datos).expect(201); const u = await registrarCreado(datos.correo);
    const otros = dto(); await post(otros).expect(201); await registrarCreado(otros.correo);
    const ruta = '/api/usuarios/' + u.id_usuario;
    await request(app.getHttpServer()).patch(ruta + '/invitacion').set('x-cuenta','0').send({ nombre_usuario: 'Prueba', correo: otros.correo }).expect(409);
    proveedor.comprobarCorreoDisponibleEnConexion.mockRejectedValueOnce(new ConflictException('Correo ocupado en la conexión propia'));
    await request(app.getHttpServer()).patch(ruta + '/invitacion').set('x-cuenta','0').send({ nombre_usuario: 'Prueba', correo: randomUUID() + '@example.test' }).expect(409);
    proveedor.retirarCorreo.mockRejectedValueOnce(new ServiceUnavailableException('Fallo simulado'));
    await request(app.getHttpServer()).post(ruta + '/cancelar-invitacion').set('x-cuenta','0').expect(503);
    expect(await prisma.usuario.findUnique({ where: { id_usuario: u.id_usuario } })).toMatchObject({ activo: false, correo: datos.correo });
    expect(await prisma.invitacionUsuario.findUnique({ where: { id_usuario: u.id_usuario } })).toMatchObject({ estado: 'cancelada', ultimo_error: 'cancelacion_no_completada' });
    await request(app.getHttpServer()).post(ruta + '/cancelar-invitacion').set('x-cuenta','0').expect(201);
    await request(app.getHttpServer()).post(ruta + '/reenviar-invitacion').set('x-cuenta','0').expect(409);
    await request(app.getHttpServer()).patch(ruta + '/activar').set('x-cuenta','0').expect(409);
  });
  it('recupera una cuenta activada conservando su usuario, revocando sesiones y verificando nuevo correo', async () => {
    const datos = dto(); await post(datos).expect(201); const u = await registrarCreado(datos.correo);
    const anterior = randomUUID(); await acceso.registrarSesion(issuer, 'auth0|' + u.id_usuario, anterior, true);
    const ruta = '/api/usuarios/' + u.id_usuario + '/recuperar-correo', nuevo = randomUUID() + '@example.test';
    const cambio = { correo: nuevo, identidad_comprobada: true, referencia: 'comprobacion-sintetica' };
    await request(app.getHttpServer()).post(ruta).set('x-cuenta','2').send(cambio).expect(403);
    await request(app.getHttpServer()).post(ruta).set('x-cuenta','0').send({ ...cambio, identidad_comprobada: false }).expect(400);
    await request(app.getHttpServer()).post(ruta).set('x-cuenta','0').send(cambio).expect(201);
    await expect(acceso.consultarCuenta(issuer, 'auth0|' + u.id_usuario, anterior)).rejects.toThrow();
    await expect(acceso.registrarSesion(issuer, 'auth0|' + u.id_usuario + '-nuevo', randomUUID(), true, datos.correo)).rejects.toThrow();
    const token = randomUUID(); await acceso.registrarSesion(issuer, 'auth0|' + u.id_usuario + '-nuevo', token, true, nuevo);
    expect((await acceso.consultarCuenta(issuer, 'auth0|' + u.id_usuario + '-nuevo', token)).id_usuario).toBe(u.id_usuario);
    expect(await prisma.eventoHistorial.count({ where: { id_elemento: u.id_usuario, accion: 'recuperacion_correo_autorizada', id_usuario_actor: ids[0] } })).toBe(1);
    await request(app.getHttpServer()).patch('/api/usuarios/' + u.id_usuario + '/desactivar').set('x-cuenta','0').expect(200);
    await request(app.getHttpServer()).patch('/api/usuarios/' + u.id_usuario + '/activar').set('x-cuenta','0').expect(200);
    await expect(acceso.consultarCuenta(issuer, 'auth0|' + u.id_usuario + '-nuevo', token)).rejects.toThrow();
  });
  it('admite correos de otra conexión en el alta y la recuperación sin vincular su identidad', async () => {
    const entorno = { ...process.env };
    Object.assign(process.env, {
      AUTH0_ISSUER_BASE_URL: issuer, AUTH0_CLIENT_ID: 'portal-prueba',
      AUTH0_M2M_CLIENT_ID: 'm2m-prueba', AUTH0_M2M_CLIENT_SECRET: 'valor-sintetico',
      AUTH0_DATABASE_CONNECTION: 'prueba', AUTH0_ACCESS_ROLE_ID: 'rol-prueba',
    });
    const auth0 = new Auth0AdministracionService();
    const datos = dto(), nuevo = randomUUID() + '@example.test';
    const ajenas = [datos.correo, nuevo].map((email, i) => ({
      user_id: `auth0|ajena-${i}`, email, identities: [{ connection: 'otra-aplicacion' }],
    }));
    const consultar = jest.spyOn(globalThis, 'fetch').mockImplementation(async (ruta, init) => {
      const url = new URL(String(ruta));
      if (url.origin !== new URL(issuer).origin) throw new Error('Destino externo inesperado');
      if (url.pathname === '/oauth/token') return globalThis.Response.json({ access_token: 'prueba', expires_in: 300 });
      if (init?.method !== 'GET') throw new Error('Escritura inesperada en Auth0');
      if (url.pathname === '/api/v2/users-by-email') return globalThis.Response.json(ajenas.filter(p => p.email === url.searchParams.get('email')));
      if (url.pathname === '/api/v2/users') return globalThis.Response.json(ajenas.filter(p => url.searchParams.get('q')?.includes(p.email)));
      throw new Error('Consulta inesperada');
    });
    try {
      proveedor.comprobarCorreoDisponibleEnConexion.mockImplementationOnce(correo => auth0.comprobarCorreoDisponibleEnConexion(correo));
      await post(datos).expect(201);
      const u = await registrarCreado(datos.correo);
      await post(datos).expect(409);
      await acceso.registrarSesion(issuer, 'auth0|' + u.id_usuario, randomUUID(), true);
      proveedor.comprobarCorreoDisponibleEnConexion.mockImplementationOnce(correo => auth0.comprobarCorreoDisponibleEnConexion(correo));
      await request(app.getHttpServer()).post('/api/usuarios/' + u.id_usuario + '/recuperar-correo').set('x-cuenta', '0')
        .send({ correo: nuevo, identidad_comprobada: true, referencia: 'verificacion-sintetica' }).expect(201);
      const identidades = await prisma.identidadAcceso.findMany({ where: { id_usuario: u.id_usuario } });
      expect(identidades.map(i => i.sujeto).sort()).toEqual(['auth0|' + u.id_usuario, 'auth0|' + u.id_usuario + '-nuevo'].sort());
      expect(identidades.every(i => i.conexion === 'prueba')).toBe(true);
      expect(await prisma.usuario.findUnique({ where: { id_usuario: u.id_usuario } })).toMatchObject({ correo: nuevo });
      expect(consultar.mock.calls.filter(([ruta]) => String(ruta).includes('/api/v2/')).every(([, init]) => init?.method === 'GET')).toBe(true);
    } finally {
      consultar.mockRestore();
      process.env = entorno;
    }
  });
  it('permite recuperar nuevamente una cuenta previamente activada cuya recuperación se canceló', async () => {
    const datos = dto(); await post(datos).expect(201); const u = await registrarCreado(datos.correo);
    await acceso.registrarSesion(issuer, 'auth0|' + u.id_usuario, randomUUID(), true);
    const api = request(app.getHttpServer()), ruta = '/api/usuarios/' + u.id_usuario;
    const cambio = { identidad_comprobada: true, referencia: 'comprobacion-sintetica' };
    await api.post(ruta + '/recuperar-correo').set('x-cuenta','0').send({ ...cambio, correo: randomUUID() + '@example.test' }).expect(201);
    await api.post(ruta + '/cancelar-invitacion').set('x-cuenta','0').expect(201);
    const nuevo = randomUUID() + '@example.test';
    await api.post(ruta + '/recuperar-correo').set('x-cuenta','0').send({ ...cambio, correo: nuevo }).expect(201);
    const token = randomUUID(); await acceso.registrarSesion(issuer, 'auth0|' + u.id_usuario + '-nuevo-2', token, true, nuevo);
    expect((await acceso.consultarCuenta(issuer, 'auth0|' + u.id_usuario + '-nuevo-2', token)).id_usuario).toBe(u.id_usuario);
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
  it('el usuario solicita su nombre, el Supervisor canaliza solo su equipo y el Superadmin decide', async () => {
    const api = request(app.getHttpServer()), ruta = '/api/usuarios/solicitudes-datos';
    await api.post(ruta).set('x-cuenta','2').send({ tipo: 'nombre', valor: 'Nombre ajeno', id_usuario: ids[1] }).expect(403);
    const r = await api.post(ruta).set('x-cuenta','1').send({ tipo: 'nombre', valor: 'Nombre solicitado' }).expect(201);
    await prisma.usuario.update({ where: { id_usuario: ids[1] }, data: { id_supervisor: ids[2] } });
    await api.post(ruta).set('x-cuenta','2').send({ tipo: 'correo', valor: 'nuevo@example.test', id_usuario: ids[1] }).expect(201);
    await api.get(ruta).set('x-cuenta','2').expect(403);
    await api.post(ruta + '/' + r.body.id + '/resolver').set('x-cuenta','2').send({ aprobar: true }).expect(403);
    const listado = await api.get(ruta).set('x-cuenta','0').expect(200);
    expect(listado.body).toEqual(expect.arrayContaining([expect.objectContaining({ id: r.body.id, valor: 'Nombre solicitado' })]));
    await api.post(ruta + '/' + r.body.id + '/resolver').set('x-cuenta','0').send({ aprobar: true }).expect(201);
    expect(await prisma.usuario.findUnique({ where: { id_usuario: ids[1] } })).toMatchObject({ nombre_usuario: 'Nombre solicitado' });
  });
});
