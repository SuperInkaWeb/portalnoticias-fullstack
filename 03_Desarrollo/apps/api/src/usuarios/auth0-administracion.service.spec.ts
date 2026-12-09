import { Auth0AdministracionService } from './auth0-administracion.service';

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
  it('no vincula por correo una identidad existente ajena', async () => {
    simular
      .mockResolvedValueOnce(
        respuesta({ access_token: 'test', expires_in: 300 }),
      )
      .mockResolvedValueOnce(respuesta({ name: 'acceso_portal' }))
      .mockResolvedValueOnce(
        respuesta([
          { user_id: 'auth0|otra', identities: [{ connection: 'personal' }] },
        ]),
      );
    await expect(
      servicio.prepararIdentidad('u', 'a@example.test', 'Persona'),
    ).rejects.toThrow('No se vinculará automáticamente');
    expect(simular).toHaveBeenCalledTimes(3);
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
