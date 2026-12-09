import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';

type PerfilAuth0 = {
  user_id: string;
  app_metadata?: { portal_usuario_id?: string };
  identities?: { connection: string }[];
};

@Injectable()
export class Auth0AdministracionService {
  private credencial?: { valor: string; vence: number };
  private obteniendo?: Promise<string>;

  configuracion() {
    const requeridas = [
      'AUTH0_ISSUER_BASE_URL',
      'AUTH0_CLIENT_ID',
      'AUTH0_M2M_CLIENT_ID',
      'AUTH0_M2M_CLIENT_SECRET',
      'AUTH0_DATABASE_CONNECTION',
      'AUTH0_ACCESS_ROLE_ID',
    ];
    return {
      disponible: requeridas.every((k) => !!process.env[k]?.trim()),
      pendientes: requeridas.filter((k) => !process.env[k]?.trim()),
    };
  }

  private opciones() {
    if (!this.configuracion().disponible)
      throw new ServiceUnavailableException(
        'Falta configurar el alta de personal con Auth0. No se ha creado ninguna cuenta.',
      );
    let emisor: URL;
    try {
      emisor = new URL(process.env.AUTH0_ISSUER_BASE_URL!);
    } catch {
      throw new ServiceUnavailableException(
        'La dirección de Auth0 no es válida.',
      );
    }
    if (
      emisor.protocol !== 'https:' ||
      emisor.username ||
      emisor.password ||
      emisor.pathname !== '/' ||
      emisor.search ||
      emisor.hash
    )
      throw new ServiceUnavailableException(
        'La dirección de Auth0 debe ser un origen HTTPS.',
      );
    return {
      emisor: emisor.origin,
      cliente: process.env.AUTH0_CLIENT_ID!,
      conexion: process.env.AUTH0_DATABASE_CONNECTION!,
      rol: process.env.AUTH0_ACCESS_ROLE_ID!,
    };
  }

  private async solicitar(ruta: string, opciones: RequestInit) {
    const { emisor } = this.opciones();
    let r: Response;
    try {
      r = await fetch(emisor + ruta, {
        ...opciones,
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
      });
    } catch {
      throw new ServiceUnavailableException(
        'No se pudo conectar con Auth0. Puedes reintentar desde Usuarios.',
      );
    }
    if (!r.ok) {
      // Interpretar solo categorías conocidas; nunca devolver el cuerpo del proveedor,
      // que puede contener correos, identificadores o detalles de las credenciales.
      const fallo = (await r.json().catch(() => null)) as {
        message?: unknown;
        error_description?: unknown;
        error?: unknown;
      } | null;
      const descripcion = [
        fallo?.message,
        fallo?.error_description,
        fallo?.error,
      ]
        .filter((v): v is string => typeof v === 'string')
        .join(' ')
        .toLowerCase();
      if (
        /connection.*(?:disabled|not enabled)|(?:disabled|not enabled).*connection/.test(
          descripcion,
        )
      )
        throw new ServiceUnavailableException(
          'Auth0 tiene deshabilitada la conexión de contraseña para esta aplicación. Revisar Authentication → Database → la conexión configurada → Applications y habilitar la aplicación administrativa y la del portal.',
        );
      if (
        /connection.*(?:not found|does not exist|invalid|unknown)/.test(
          descripcion,
        )
      )
        throw new ServiceUnavailableException(
          'Auth0 no reconoce la conexión de contraseña configurada. Comprobar que AUTH0_DATABASE_CONNECTION coincida exactamente con su nombre en Authentication → Database.',
        );
      if (
        ruta === '/api/v2/users' &&
        r.status === 400 &&
        /password/.test(descripcion)
      )
        throw new ServiceUnavailableException(
          'Auth0 rechazó la contraseña técnica inicial según la política de la conexión. La cuenta del portal sigue pendiente; revisar la política antes de reintentar.',
        );
      if (r.status === 409)
        throw new ConflictException(
          'Ya existe una identidad de Auth0 para ese correo. Se requiere revisar su vinculación antes de autorizarla.',
        );
      throw new ServiceUnavailableException(
        r.status === 429
          ? 'Auth0 limitó las solicitudes. Espera antes de reintentar.'
          : ruta === '/api/v2/users'
            ? 'Auth0 rechazó la creación de la cuenta de contraseña. Revisar la conexión de Database, sus aplicaciones habilitadas y el permiso create:users. Todavía no se ha solicitado el envío del correo.'
            : 'Auth0 no pudo completar la invitación. Revisar la configuración y los permisos del servicio.',
      );
    }
    return r;
  }

  private async token(): Promise<string> {
    const { emisor } = this.opciones();
    if (this.credencial && this.credencial.vence > Date.now())
      return this.credencial.valor;
    if (this.obteniendo) return this.obteniendo;
    this.obteniendo = (async () => {
      const r = await this.solicitar('/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'client_credentials',
          client_id: process.env.AUTH0_M2M_CLIENT_ID,
          client_secret: process.env.AUTH0_M2M_CLIENT_SECRET,
          audience: emisor + '/api/v2/',
        }),
      });
      const datos = (await r.json()) as {
        access_token?: string;
        expires_in?: number;
      };
      if (!datos.access_token || typeof datos.expires_in !== 'number')
        throw new ServiceUnavailableException(
          'Auth0 no devolvió una credencial administrativa válida.',
        );
      this.credencial = {
        valor: datos.access_token,
        vence: Date.now() + Math.max(0, datos.expires_in - 60) * 1000,
      };
      return datos.access_token;
    })();
    try {
      return await this.obteniendo;
    } finally {
      this.obteniendo = undefined;
    }
  }

  private async management(ruta: string, metodo = 'GET', datos?: unknown) {
    const token = await this.token();
    return this.solicitar('/api/v2/' + ruta, {
      method: metodo,
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: datos === undefined ? undefined : JSON.stringify(datos),
    });
  }

  async prepararIdentidad(id_usuario: string, correo: string, nombre: string) {
    const cfg = this.opciones();
    const rol = (await (
      await this.management('roles/' + encodeURIComponent(cfg.rol))
    ).json()) as { name?: string };
    if (rol.name !== 'acceso_portal')
      throw new ServiceUnavailableException(
        'El rol configurado en Auth0 debe ser acceso_portal.',
      );
    const perfiles = (await (
      await this.management(
        'users-by-email?email=' + encodeURIComponent(correo),
      )
    ).json()) as PerfilAuth0[];
    if (!Array.isArray(perfiles))
      throw new ServiceUnavailableException(
        'Auth0 no devolvió una lista válida de identidades.',
      );
    const coincidentes = perfiles.filter((p) =>
      p.identities?.some((i) => i.connection === cfg.conexion),
    );
    if (
      coincidentes.some((p) => p.app_metadata?.portal_usuario_id !== id_usuario)
    )
      throw new ConflictException(
        'Ese correo ya tiene una cuenta de contraseña en Auth0. No se vinculará automáticamente.',
      );
    let perfil = coincidentes.find(
      (p) => p.app_metadata?.portal_usuario_id === id_usuario,
    );
    if (!perfil) {
      // La contraseña técnica es aleatoria, no se conserva ni se comunica a nadie.
      perfil = (await (
        await this.management('users', 'POST', {
          connection: cfg.conexion,
          email: correo,
          name: nombre,
          password: randomBytes(36).toString('base64url') + 'aA1!',
          email_verified: false,
          verify_email: false,
          app_metadata: { portal_usuario_id: id_usuario },
        })
      ).json()) as PerfilAuth0;
    }
    if (!perfil.user_id?.startsWith('auth0|'))
      throw new ServiceUnavailableException(
        'Auth0 no devolvió una identidad de contraseña válida.',
      );
    return {
      emisor: cfg.emisor + '/',
      sujeto: perfil.user_id,
      conexion: cfg.conexion,
    };
  }

  async autorizarEntrada(sujeto: string) {
    await this.management(
      'users/' + encodeURIComponent(sujeto) + '/roles',
      'POST',
      { roles: [this.opciones().rol] },
    );
  }

  async enviarInvitacion(correo: string) {
    const cfg = this.opciones();
    await this.solicitar('/dbconnections/change_password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: cfg.cliente,
        email: correo,
        connection: cfg.conexion,
      }),
    });
  }
}
