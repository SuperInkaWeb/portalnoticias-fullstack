import { AltaIdentidadNoIniciada, Auth0AdministracionService } from './auth0-administracion.service';

describe('Administración Auth0 sin llamadas reales', () => {
  const original = { ...process.env };
  let servicio: Auth0AdministracionService;
  let simular: jest.SpyInstance<
    ReturnType<typeof fetch>,
    Parameters<typeof fetch>
  >;
  const respuesta = (datos: unknown, status = 200) =>
    new Response(JSON.stringify(datos), { status });
  beforeEach(() => {
    Object.assign(process.env, {
      AUTH0_ISSUER_BASE_URL: 'https://tenant.invalid/',
      AUTH0_CLIENT_ID: 'portal',
      AUTH0_M2M_CLIENT_ID: 'm2m',
      AUTH0_M2M_CLIENT_SECRET: 'secreto-prueba',
      AUTH0_DATABASE_CONNECTION: 'personal',
      AUTH0_ACCESS_ROLE_ID: 'rol-prueba',
    });
    servicio = new Auth0AdministracionService();
    simular = jest.spyOn(globalThis, 'fetch');
  });
  afterEach(() => {
    process.env = { ...original };
    simular.mockRestore();
  });
  it('rechaza credenciales incompletas sin llamadas externas', async () => {
    delete process.env.AUTH0_M2M_CLIENT_SECRET;
    expect(servicio.configuracion()).toEqual({
      disponible: false,
      pendientes: ['AUTH0_M2M_CLIENT_SECRET'],
    });
    await expect(
      servicio.prepararIdentidad('u', 'a@example.test', 'Persona'),
    ).rejects.toThrow('Falta configurar');
    expect(simular).not.toHaveBeenCalled();
  });
  it('elimina una identidad inicial propia, bloqueada y sin actividad, comprobando la disponibilidad final', async () => {
    const identidad = { user_id: 'auth0|u', app_metadata: { portal_usuario_id: 'u' }, blocked: true, logins_count: 0, identities: [{ connection: 'personal' }] };
    let eliminada = false;
    simular.mockImplementation(async (ruta, opciones) => {
      const url = String(ruta);
      if (url.endsWith('/oauth/token')) return respuesta({ access_token: 'test', expires_in: 300 });
      if (opciones?.method === 'DELETE') { eliminada = true; return new Response(null, { status: 204 }); }
      if (url.includes('/roles?')) return respuesta([{ id: 'rol-prueba' }]);
      if (url.endsWith('/users/auth0%7Cu')) return eliminada ? respuesta({}, 404) : respuesta(identidad);
      if (url.includes('q=email')) return respuesta([{ ...identidad, email: 'a@example.test' }]);
      return respuesta([]);
    });
    await servicio.eliminarIdentidadesInvitacion('u', 'a@example.test', [{ emisor: 'https://tenant.invalid/', sujeto: 'auth0|u', conexion: 'personal' }]);
    expect(simular.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toHaveLength(1);
    await servicio.comprobarCorreoDisponible('a@example.test');
  });
  it.each([200, 403])('bloquea toda eliminación si existe una organización o la consulta falla (%s)', async status => {
    const identidad = { user_id: 'auth0|u', app_metadata: { portal_usuario_id: 'u' }, blocked: true, logins_count: 0, identities: [{ connection: 'personal' }] };
    simular.mockImplementation(async ruta => {
      const url = String(ruta);
      if (url.endsWith('/oauth/token')) return respuesta({ access_token: 'test', expires_in: 300 });
      if (url.endsWith('/users/auth0%7Cu')) return respuesta(identidad);
      if (url.includes('/roles?')) return respuesta([{ id: 'rol-prueba' }]);
      if (url.includes('/organizations?')) return respuesta([{ id: 'organizacion-ajena' }], status);
      return respuesta([]);
    });
    await expect(servicio.eliminarIdentidadesInvitacion('u','a@example.test',[{ emisor:'https://tenant.invalid/', sujeto:'auth0|u', conexion:'personal' }])).rejects.toThrow();
    expect(simular.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });
  it('conserva la protección de correos ocupados cuando el índice apunta a una identidad vigente', async () => {
    simular.mockImplementation(async ruta => {
      const url = String(ruta);
      if (url.endsWith('/oauth/token')) return respuesta({ access_token: 'test', expires_in: 300 });
      if (url.includes('q=email')) return respuesta([{ user_id: 'auth0|otra', email: 'a@example.test' }]);
      if (url.endsWith('/users/auth0%7Cotra')) return respuesta({ user_id: 'auth0|otra', email: 'A@example.test' });
      return respuesta([]);
    });
    await expect(servicio.comprobarCorreoDisponible('a@example.test')).rejects.toThrow('ya está registrado');
  });
  it('comprueba una identidad ajena por correo para la eliminación exclusivamente local sin escrituras de Management API', async () => {
    const ajena = { user_id: 'auth0|ajena', email: 'a@example.test', identities: [{ connection: 'personal' }] };
    simular.mockImplementation(async (ruta) => {
      const url = String(ruta);
      if (url.endsWith('/oauth/token')) return respuesta({ access_token: 'test', expires_in: 300 });
      if (url.includes('/users-by-email?')) return respuesta([ajena]);
      if (url.endsWith('/users/auth0%7Cajena')) return respuesta(ajena);
      return respuesta([]);
    });
    await expect(servicio.comprobarAprovisionamientoLocal('u', 'a@example.test', [])).resolves.toEqual({ correoAjeno: true });
    const management = simular.mock.calls.filter(([ruta]) => String(ruta).includes('/api/v2/'));
    expect(management.length).toBeGreaterThan(0);
    expect(management.every(([, opciones]) => opciones?.method === 'GET')).toBe(true);
  });
  it('comprueba una identidad propia registrada e inactiva sin cambiarla en Auth0', async () => {
    const propia = { user_id: 'auth0|u', email: 'a@example.test', app_metadata: { portal_usuario_id: 'u' }, blocked: true, logins_count: 0, identities: [{ connection: 'personal' }] };
    simular.mockImplementation(async ruta => {
      const url = String(ruta);
      if (url.endsWith('/oauth/token')) return respuesta({ access_token: 'test', expires_in: 300 });
      if (url.endsWith('/users/auth0%7Cu')) return respuesta(propia);
      return respuesta([propia]);
    });
    const local = { emisor: 'https://tenant.invalid/', sujeto: 'auth0|u', conexion: 'personal' };
    await expect(servicio.comprobarAprovisionamientoLocal('u', 'a@example.test', [local])).resolves.toEqual({ correoAjeno: false });
    expect(simular.mock.calls.filter(([ruta]) => String(ruta).includes('/api/v2/')).every(([, opciones]) => opciones?.method === 'GET')).toBe(true);
    // Una cuenta externa propia sin un vínculo registrado representa un aprovisionamiento incierto.
    await expect(servicio.comprobarAprovisionamientoLocal('u', 'a@example.test', [])).rejects.toThrow('no está confirmado');
  });
  it('rechaza identidades usadas o ajenas sin emitir DELETE', async () => {
    simular.mockImplementation(async (ruta) => {
      const url = String(ruta);
      if (url.endsWith('/oauth/token')) return respuesta({ access_token: 'test', expires_in: 300 });
      if (url.endsWith('/users/auth0%7Cu')) return respuesta({ user_id: 'auth0|u', app_metadata: { portal_usuario_id: 'u' }, blocked: true, logins_count: 1, identities: [{ connection: 'personal' }] });
      return respuesta([]);
    });
    await expect(servicio.eliminarIdentidadesInvitacion('u','a@example.test',[{ emisor:'https://tenant.invalid/', sujeto:'auth0|u', conexion:'personal' }])).rejects.toThrow('uso previo');
    expect(simular.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });
  it('no vincula por correo una identidad existente ajena', async () => {
    simular
      .mockResolvedValueOnce(
        respuesta({ access_token: 'test', expires_in: 300 }),
      )
      .mockResolvedValueOnce(respuesta({ name: 'acceso_portal' }))
      .mockResolvedValueOnce(
        respuesta([
          { user_id: 'auth0|otra', email: 'a@example.test', identities: [{ connection: 'personal' }] },
        ]),
      );
    await expect(
      servicio.prepararIdentidad('u', 'a@example.test', 'Persona'),
    ).rejects.toBeInstanceOf(AltaIdentidadNoIniciada);
    expect(simular).toHaveBeenCalledTimes(3);
    expect(simular.mock.calls.some(([ruta, init]) => String(ruta).endsWith('/api/v2/users') && init?.method === 'POST')).toBe(false);
  });
  it.each(['timeout', 'conflicto HTTP'])('no acredita ausencia de creación tras un %s de POST users', async tipo => {
    simular
      .mockResolvedValueOnce(respuesta({ access_token: 'test', expires_in: 300 }))
      .mockResolvedValueOnce(respuesta({ name: 'acceso_portal' }))
      .mockResolvedValueOnce(respuesta([]));
    if (tipo === 'timeout') simular.mockRejectedValueOnce(new Error('Timeout'));
    else simular.mockResolvedValueOnce(respuesta({ message: 'Conflicto' }, 409));
    const operacion = servicio.prepararIdentidad('u', 'a@example.test', 'Persona');
    await expect(operacion).rejects.toThrow();
    await expect(operacion).rejects.not.toBeInstanceOf(AltaIdentidadNoIniciada);
    expect(simular.mock.calls.some(([ruta, init]) => String(ruta).endsWith('/api/v2/users') && init?.method === 'POST')).toBe(true);
  });
  it('recupera una identidad propia sin volver a crearla', async () => {
    simular
      .mockResolvedValueOnce(
        respuesta({ access_token: 'test', expires_in: 300 }),
      )
      .mockResolvedValueOnce(respuesta({ name: 'acceso_portal' }))
      .mockResolvedValueOnce(
        respuesta([
          {
            user_id: 'auth0|u',
            email: 'a@example.test',
            identities: [{ connection: 'personal' }],
            app_metadata: { portal_usuario_id: 'u' },
          },
        ]),
      );
    expect(
      await servicio.prepararIdentidad('u', 'a@example.test', 'Persona'),
    ).toEqual({
      emisor: 'https://tenant.invalid/',
      sujeto: 'auth0|u',
      conexion: 'personal',
    });
    expect(simular).toHaveBeenCalledTimes(3);
  });
  it('crea una cuenta con contraseña aleatoria y envía el correo mediante Authentication API', async () => {
    simular
      .mockResolvedValueOnce(
        respuesta({ access_token: 'test', expires_in: 300 }),
      )
      .mockResolvedValueOnce(respuesta({ name: 'acceso_portal' }))
      .mockResolvedValueOnce(respuesta([]))
      .mockResolvedValueOnce(respuesta({ user_id: 'auth0|nueva' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response('Correo aceptado'));
    await servicio.prepararIdentidad('u', 'a@example.test', 'Persona');
    await servicio.autorizarEntrada('auth0|nueva');
    await servicio.enviarInvitacion('a@example.test');
    const crear = JSON.parse(simular.mock.calls[3][1]!.body as string) as {
      password: string;
      verify_email: boolean;
      email_verified: boolean;
    };
    expect(crear.password.length).toBeGreaterThan(40);
    expect(crear.email_verified).toBe(false);
    expect(crear.verify_email).toBe(false);
    expect(simular.mock.calls[5][0]).toBe(
      'https://tenant.invalid/dbconnections/change_password',
    );
    expect(
      simular.mock.calls.filter(
        (c) => c[0] === 'https://tenant.invalid/oauth/token',
      ),
    ).toHaveLength(1);
  });
  it('oculta errores sensibles del proveedor', async () => {
    simular.mockResolvedValueOnce(
      new Response('secreto de proveedor', { status: 500 }),
    );
    await expect(servicio.enviarInvitacion('a@example.test')).rejects.toThrow(
      'Auth0 no pudo completar',
    );
  });
  it('rechaza un correo externo aunque la búsqueda exacta no encuentre su variante de mayúsculas', async () => {
    simular.mockResolvedValueOnce(respuesta({ access_token: 'test', expires_in: 300 }))
      .mockResolvedValueOnce(respuesta([]))
      .mockResolvedValueOnce(respuesta([{ user_id: 'google-oauth2|ajeno', email: 'A@example.test' }]))
      .mockResolvedValueOnce(respuesta({ user_id: 'google-oauth2|ajeno', email: 'A@example.test' }));
    await expect(servicio.comprobarCorreoDisponible('a@example.test')).rejects.toThrow('ya está registrado');
  });
  describe('Disponibilidad limitada a la conexión propia', () => {
    const perfil = (conexion: string, sujeto = 'auth0|otra', email = 'a@example.test') => ({
      user_id: sujeto, email, identities: [{ connection: conexion }],
    });
    function prepararConsulta(exactos: unknown, indice: unknown) {
      simular.mockResolvedValueOnce(respuesta({ access_token: 'test', expires_in: 300 }))
        .mockResolvedValueOnce(respuesta(exactos))
        .mockResolvedValueOnce(respuesta(indice));
    }
    it('permite el correo que pertenece exclusivamente a otras conexiones', async () => {
      const ajenas = [perfil('otra-app'), perfil('google-oauth2', 'google-oauth2|otra')];
      prepararConsulta(ajenas, ajenas);
      await expect(servicio.comprobarCorreoDisponibleEnConexion('a@example.test')).resolves.toBeUndefined();
      expect(simular).toHaveBeenCalledTimes(3);
      expect(simular.mock.calls.slice(1).every(([, init]) => init?.method === 'GET')).toBe(true);
    });
    it.each([false, true])('rechaza una identidad de la conexión propia aunque esté bloqueada (%s)', async blocked => {
      prepararConsulta([perfil('otra-app'), { ...perfil('personal', 'auth0|propia'), blocked }], []);
      await expect(servicio.comprobarCorreoDisponibleEnConexion('a@example.test')).rejects.toThrow('ya está registrado');
    });
    it.each(['personal', 'otra-app'])('consulta la identidad vigente de una variante de mayúsculas (%s)', async conexion => {
      prepararConsulta([], [perfil('otra-app', 'auth0|otra', 'A@example.test')]);
      simular.mockResolvedValueOnce(respuesta(perfil(conexion, 'auth0|otra', 'A@example.test')));
      const comprobacion = servicio.comprobarCorreoDisponibleEnConexion('a@example.test');
      if (conexion === 'personal') await expect(comprobacion).rejects.toThrow('ya está registrado');
      else await expect(comprobacion).resolves.toBeUndefined();
      expect(simular).toHaveBeenLastCalledWith(expect.stringContaining('/users/auth0%7Cotra'), expect.objectContaining({ method: 'GET' }));
    });
    it.each([404, 200])('ignora un resultado del índice eliminado o con correo anterior (%s)', async status => {
      prepararConsulta([], [perfil('personal')]);
      simular.mockResolvedValueOnce(respuesta(perfil('personal', 'auth0|otra', 'distinto@example.test'), status));
      await expect(servicio.comprobarCorreoDisponibleEnConexion('a@example.test')).resolves.toBeUndefined();
    });
    it.each([
      { user_id: 'auth0|otra', email: 'a@example.test' },
      { ...perfil('otra-app'), identities: [] },
      { ...perfil('otra-app'), identities: [{ connection: 'otra-app' }, {}] },
    ])('bloquea una identidad de conexión no comprobable (%j)', async ambigua => {
      prepararConsulta([ambigua], []);
      await expect(servicio.comprobarCorreoDisponibleEnConexion('a@example.test')).rejects.toThrow('conexión comprobable');
    });
    it('bloquea una búsqueda truncada', async () => {
      prepararConsulta([], Array.from({ length: 100 }, (_, i) => perfil('otra-app', `auth0|${i}`)));
      await expect(servicio.comprobarCorreoDisponibleEnConexion('a@example.test')).rejects.toThrow('todas las identidades');
    });
    it('bloquea una respuesta por ID que no corresponde a la identidad solicitada', async () => {
      prepararConsulta([], [perfil('otra-app')]);
      simular.mockResolvedValueOnce(respuesta(perfil('otra-app', 'auth0|distinta')));
      await expect(servicio.comprobarCorreoDisponibleEnConexion('a@example.test')).rejects.toThrow('comprobar el correo');
    });
    it('bloquea un perfil con vínculos a la conexión propia y otra conexión', async () => {
      prepararConsulta([{ ...perfil('otra-app'), identities: [{ connection: 'otra-app' }, { connection: 'personal' }] }], []);
      await expect(servicio.comprobarCorreoDisponibleEnConexion('a@example.test')).rejects.toThrow('ya está registrado');
    });
    it('crea una identidad independiente y reenvía únicamente a la identidad propia', async () => {
      const ajena = perfil('otra-app');
      const propia = { ...perfil('personal', 'auth0|nueva'), app_metadata: { portal_usuario_id: 'u' } };
      simular.mockResolvedValueOnce(respuesta({ access_token: 'test', expires_in: 300 }))
        .mockResolvedValueOnce(respuesta({ name: 'acceso_portal' }))
        .mockResolvedValueOnce(respuesta([ajena]))
        .mockResolvedValueOnce(respuesta(propia))
        .mockResolvedValueOnce(respuesta({ name: 'acceso_portal' }))
        .mockResolvedValueOnce(respuesta([ajena, propia]))
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
        .mockResolvedValueOnce(new Response('Correo aceptado'));
      expect(await servicio.prepararIdentidad('u', 'a@example.test', 'Persona')).toMatchObject({ sujeto: propia.user_id });
      const identidad = await servicio.prepararIdentidad('u', 'a@example.test', 'Persona');
      expect(identidad.sujeto).toBe(propia.user_id);
      await servicio.autorizarEntrada(identidad.sujeto);
      await servicio.enviarInvitacion('a@example.test');
      const escrituras = simular.mock.calls.filter(([ruta, init]) => init?.method === 'POST' && !String(ruta).endsWith('/oauth/token'));
      expect(escrituras.map(([ruta]) => new URL(String(ruta)).pathname)).toEqual([
        '/api/v2/users', '/api/v2/users/auth0%7Cnueva/roles', '/dbconnections/change_password',
      ]);
      expect(JSON.parse(String(escrituras[0][1]!.body))).toMatchObject({ connection: 'personal', app_metadata: { portal_usuario_id: 'u' } });
      expect(JSON.parse(String(escrituras[2][1]!.body))).toMatchObject({ connection: 'personal', email: 'a@example.test' });
    });
    it('impide reutilizar una identidad propia que también tiene otra conexión', async () => {
      const vinculada = { ...perfil('personal'), app_metadata: { portal_usuario_id: 'u' }, identities: [{ connection: 'personal' }, { connection: 'otra-app' }] };
      simular.mockResolvedValueOnce(respuesta({ access_token: 'test', expires_in: 300 }))
        .mockResolvedValueOnce(respuesta({ name: 'acceso_portal' }))
        .mockResolvedValueOnce(respuesta([vinculada]))
        .mockResolvedValueOnce(respuesta([vinculada]));
      await expect(servicio.prepararIdentidad('u', 'a@example.test', 'Persona')).rejects.toBeInstanceOf(AltaIdentidadNoIniciada);
      await expect(servicio.retirarCorreo('u', 'a@example.test')).rejects.toThrow('otros vínculos');
      expect(simular.mock.calls.filter(([ruta]) => String(ruta).includes('/api/v2/')).every(([, init]) => init?.method === 'GET')).toBe(true);
    });
  });
  it('retira solo la identidad de contraseña vinculada al usuario del portal', async () => {
    simular.mockResolvedValueOnce(respuesta({ access_token: 'test', expires_in: 300 }))
      .mockResolvedValueOnce(respuesta([
        { user_id: 'auth0|propio', app_metadata: { portal_usuario_id: 'u' }, identities: [{ connection: 'personal' }] },
        { user_id: 'auth0|ajeno', app_metadata: { portal_usuario_id: 'otro' }, identities: [{ connection: 'personal' }] },
        { user_id: 'google-oauth2|propio', app_metadata: { portal_usuario_id: 'u' }, identities: [{ connection: 'google-oauth2' }] },
      ])).mockResolvedValueOnce(respuesta({ blocked: true }));
    await servicio.retirarCorreo('u', 'a@example.test');
    expect(simular).toHaveBeenCalledTimes(3);
    expect(simular).toHaveBeenLastCalledWith(expect.stringContaining('users/auth0%7Cpropio'), expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ blocked: true }) }));
  });
  it.each([
    ['connection is disabled', 'deshabilitada la conexión'],
    ['connection does not exist', 'no reconoce la conexión'],
    ['PasswordStrengthError: password policy', 'contraseña técnica inicial'],
  ])(
    'explica el rechazo de creación sin exponer datos: %s',
    async (causa, mensaje) => {
      simular
        .mockResolvedValueOnce(
          respuesta({ access_token: 'test', expires_in: 300 }),
        )
        .mockResolvedValueOnce(respuesta({ name: 'acceso_portal' }))
        .mockResolvedValueOnce(respuesta([]))
        .mockResolvedValueOnce(
          respuesta(
            { message: causa + ' a@example.test secreto-proveedor' },
            400,
          ),
        );
      await expect(
        servicio.prepararIdentidad('u', 'a@example.test', 'Persona'),
      ).rejects.toThrow(mensaje);
      expect(simular).toHaveBeenCalledTimes(4);
    },
  );
});
