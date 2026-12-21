import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';

type PerfilAuth0 = {
  user_id: string;
  email?: string;
  blocked?: boolean;
  logins_count?: number;
  last_login?: string;
  email_verified?: boolean;
  app_metadata?: { portal_usuario_id?: string };
  identities?: { connection: string }[];
};

// Solo se utiliza cuando la comprobación previa impide llegar al alta
// externa. Un conflicto devuelto por POST /users no acredita este hecho.
export class AltaIdentidadNoIniciada extends ConflictException {}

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

  private async solicitar(ruta: string, opciones: RequestInit, admitirAusente = false) {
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
    if (admitirAusente && r.status === 404) return r;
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

  private async management(ruta: string, metodo = 'GET', datos?: unknown, admitirAusente = false) {
    const token = await this.token();
    return this.solicitar('/api/v2/' + ruta, {
      method: metodo,
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: datos === undefined ? undefined : JSON.stringify(datos),
    }, admitirAusente);
  }

  private perteneceConexion(perfil: PerfilAuth0, conexion: string): boolean {
    if (typeof perfil?.user_id !== 'string' || !perfil.user_id ||
        !Array.isArray(perfil.identities) || !perfil.identities.length ||
        perfil.identities.some(i => typeof i?.connection !== 'string' || !i.connection.trim()))
      throw new ServiceUnavailableException('Auth0 no devolvió una identidad con conexión comprobable.');
    return perfil.identities.some(i => i.connection === conexion);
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
    const coincidentes = perfiles.filter(p => {
      if (typeof p?.email !== 'string' || p.email.toLowerCase() !== correo.toLowerCase())
        throw new ServiceUnavailableException('Auth0 no pudo comprobar el correo de la identidad.');
      return this.perteneceConexion(p, cfg.conexion);
    });
    if (
      coincidentes.length > 1 || coincidentes.some(p =>
        p.app_metadata?.portal_usuario_id !== id_usuario || p.identities!.length !== 1)
    )
      throw new AltaIdentidadNoIniciada(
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
    if (perfil.blocked)
      throw new ConflictException(
        'La identidad anterior fue retirada. Utiliza un correo disponible y verificado.',
      );
    return {
      emisor: cfg.emisor + '/',
      sujeto: perfil.user_id,
      conexion: cfg.conexion,
    };
  }

  async comprobarCorreoDisponible(correo: string) {
    const exactos = (await (
      await this.management(
        'users-by-email?email=' + encodeURIComponent(correo),
      )
    ).json()) as PerfilAuth0[];
    const busqueda = (await (
      await this.management(
        'users?search_engine=v3&per_page=100&q=' +
          encodeURIComponent(`email:"${correo.replace(/["\\]/g, '\\$&')}"`),
      )
    ).json()) as PerfilAuth0[];
    if (!Array.isArray(exactos) || !Array.isArray(busqueda))
      throw new ServiceUnavailableException(
        'Auth0 no pudo comprobar el correo.',
      );
    let ocupado = exactos.length > 0;
    // El índice puede conservar perfiles eliminados o con un correo anterior.
    for (const perfil of busqueda) {
      if (ocupado) break;
      if (perfil.email?.toLowerCase() !== correo.toLowerCase()) continue;
      if (!perfil.user_id) throw new ServiceUnavailableException('Auth0 no devolvió una identidad comprobable.');
      const actual = await this.management('users/' + encodeURIComponent(perfil.user_id), 'GET', undefined, true);
      if (actual.status === 404) continue;
      const vigente = (await actual.json()) as PerfilAuth0;
      if (vigente.user_id !== perfil.user_id || typeof vigente.email !== 'string')
        throw new ServiceUnavailableException('Auth0 no pudo comprobar el correo de la identidad.');
      ocupado = vigente.email.toLowerCase() === correo.toLowerCase();
    }
    if (ocupado)
      throw new ConflictException(
        'El nuevo correo ya está registrado en Auth0. Revisa su titularidad antes de continuar.',
      );
  }

  // La disponibilidad para alta y cambio de correo se limita a la conexión
  // del portal. La eliminación externa conserva su comprobación del tenant.
  async comprobarCorreoDisponibleEnConexion(correo: string) {
    const { conexion } = this.opciones();
    const normalizado = correo.toLowerCase();
    const exactos: unknown = await (await this.management(
      'users-by-email?email=' + encodeURIComponent(correo),
    )).json();
    const busqueda: unknown = await (await this.management(
      'users?search_engine=v3&per_page=100&q=' +
        encodeURIComponent(`email:"${correo.replace(/["\\]/g, '\\$&')}"`),
    )).json();
    if (!Array.isArray(exactos) || !Array.isArray(busqueda) || busqueda.length >= 100)
      throw new ServiceUnavailableException('Auth0 no pudo comprobar todas las identidades del correo.');

    const comprobar = (perfil: PerfilAuth0) => {
      if (this.perteneceConexion(perfil, conexion))
        throw new ConflictException('Ese correo ya está registrado en la conexión de contraseña del portal.');
    };
    const comprobados = new Set<string>();
    for (const perfil of exactos as PerfilAuth0[]) {
      if (typeof perfil?.email !== 'string' || perfil.email.toLowerCase() !== normalizado)
        throw new ServiceUnavailableException('Auth0 no pudo comprobar el correo de la identidad.');
      comprobar(perfil);
      if (comprobados.has(perfil.user_id))
        throw new ServiceUnavailableException('Auth0 devolvió identidades ambiguas para el correo.');
      comprobados.add(perfil.user_id);
    }
    // La búsqueda indexada puede encontrar variantes de mayúsculas, pero
    // sus resultados pueden estar desactualizados. Confirmarlos por ID.
    for (const perfil of busqueda as PerfilAuth0[]) {
      if (typeof perfil?.email !== 'string' || typeof perfil.user_id !== 'string' || !perfil.user_id)
        throw new ServiceUnavailableException('Auth0 no devolvió una identidad comprobable.');
      if (perfil.email.toLowerCase() !== normalizado || comprobados.has(perfil.user_id)) continue;
      const actual = await this.management('users/' + encodeURIComponent(perfil.user_id), 'GET', undefined, true);
      if (actual.status === 404) continue;
      const vigente = (await actual.json()) as PerfilAuth0;
      if (vigente?.user_id !== perfil.user_id || typeof vigente.email !== 'string')
        throw new ServiceUnavailableException('Auth0 no pudo comprobar el correo de la identidad.');
      if (vigente.email.toLowerCase() === normalizado) comprobar(vigente);
      comprobados.add(perfil.user_id);
    }
  }

  async eliminarIdentidadesInvitacion(idUsuario: string, correo: string, identidades: { emisor: string; sujeto: string; conexion: string }[]) {
    const cfg = this.opciones();
    if (identidades.some(i => i.emisor !== cfg.emisor + '/' || i.conexion !== cfg.conexion || !i.sujeto.startsWith('auth0|')))
      throw new ConflictException('Existe una identidad de otra conexión que requiere revisión manual.');
    const porCorreo = (await (await this.management('users-by-email?email=' + encodeURIComponent(correo))).json()) as PerfilAuth0[];
    const porPropietario = (await (await this.management('users?search_engine=v3&per_page=100&q=' + encodeURIComponent(`app_metadata.portal_usuario_id:"${idUsuario}"`))).json()) as PerfilAuth0[];
    if (!Array.isArray(porCorreo) || !Array.isArray(porPropietario) || porPropietario.length >= 100) throw new ServiceUnavailableException('No se pudo comprobar el conjunto completo de identidades.');
    if (porCorreo.some(p => p.app_metadata?.portal_usuario_id !== idUsuario)) throw new ConflictException('El correo también pertenece a otra identidad de Auth0. No se ha eliminado ninguna.');
    const sujetos = [...new Set([...identidades.map(i => i.sujeto), ...porCorreo.map(p => p.user_id), ...porPropietario.map(p => p.user_id)])];
    const eliminables: string[] = [];
    for (const sujeto of sujetos) {
      if (!sujeto?.startsWith('auth0|')) throw new ConflictException('Se encontró una identidad que no pertenece a la conexión de contraseña.');
      const ruta = 'users/' + encodeURIComponent(sujeto);
      const respuesta = await this.management(ruta, 'GET', undefined, true);
      if (respuesta.status === 404) continue;
      const p = (await respuesta.json()) as PerfilAuth0;
      const sinUso = p.logins_count === 0 || (p.logins_count === undefined && !p.last_login && p.email_verified === false);
      if (p.user_id !== sujeto || p.app_metadata?.portal_usuario_id !== idUsuario || p.blocked !== true || !sinUso || p.last_login || p.identities?.length !== 1 || p.identities[0].connection !== cfg.conexion || Object.keys(p.app_metadata).some(k => k !== 'portal_usuario_id'))
        throw new ConflictException('Auth0 conserva una identidad con uso previo, otros vínculos o bloqueo no comprobado. Requiere revisión manual.');
      const roles = (await (await this.management(ruta + '/roles?per_page=100')).json()) as { id: string }[];
      if (!Array.isArray(roles) || roles.some(r => r.id !== cfg.rol)) throw new ConflictException('La identidad tiene permisos ajenos al portal.');
      const organizaciones: unknown = await (await this.management(ruta + '/organizations?page=0&per_page=1&include_totals=false')).json();
      if (!Array.isArray(organizaciones))
        throw new ServiceUnavailableException('Auth0 no pudo comprobar las organizaciones de la identidad.');
      if (organizaciones.length)
        throw new ConflictException('La identidad pertenece a una organización de Auth0 y requiere revisión manual.');
      eliminables.push(ruta);
    }
    // Todas las identidades se comprueban antes de eliminar una sola.
    for (const ruta of eliminables) await this.management(ruta, 'DELETE', undefined, true);
    // Confirma la ausencia mediante lecturas consistentes por identificador y correo.
    for (const ruta of eliminables) {
      const comprobacion = await this.management(ruta, 'GET', undefined, true);
      if (comprobacion.status !== 404)
        throw new ServiceUnavailableException('Auth0 aún conserva una identidad de la invitación. Reintenta la eliminación.');
    }
    await this.comprobarCorreoDisponible(correo);
  }

  // Solo lecturas de Management API. Una cuenta ajena que use el correo no
  // pertenece a la invitación y debe conservarse sin ninguna modificación.
  async comprobarAprovisionamientoLocal(
    idUsuario: string,
    correo: string,
    identidades: { emisor: string; sujeto: string; conexion: string }[],
  ) {
    const cfg = this.opciones();
    if (identidades.some(i => i.emisor !== cfg.emisor + '/' ||
        i.conexion !== cfg.conexion || !i.sujeto.startsWith('auth0|')))
      throw new ConflictException('Existe una identidad local de otra conexión que requiere revisión manual.');

    const porCorreo: unknown = await (await this.management(
      'users-by-email?email=' + encodeURIComponent(correo),
    )).json();
    const porPropietario: unknown = await (await this.management(
      'users?search_engine=v3&per_page=100&q=' + encodeURIComponent(`app_metadata.portal_usuario_id:"${idUsuario}"`),
    )).json();
    if (!Array.isArray(porCorreo) || !Array.isArray(porPropietario) || porPropietario.length >= 100)
      throw new ServiceUnavailableException('No se pudo comprobar el aprovisionamiento en Auth0.');
    const encontrados = [...porCorreo, ...porPropietario] as PerfilAuth0[];
    if (encontrados.some(p => typeof p?.user_id !== 'string' || !p.user_id))
      throw new ServiceUnavailableException('Auth0 devolvió una identidad no comprobable.');
    const locales = new Set(identidades.map(i => i.sujeto));
    const sujetos = new Set([...locales, ...encontrados.map(p => p.user_id)]);
    let correoAjeno = false;
    for (const sujeto of sujetos) {
      const r = await this.management('users/' + encodeURIComponent(sujeto), 'GET', undefined, true);
      if (r.status === 404) continue;
      const p = (await r.json()) as PerfilAuth0;
      if (p.user_id !== sujeto)
        throw new ServiceUnavailableException('Auth0 devolvió una identidad no comprobable.');
      if (p.app_metadata?.portal_usuario_id !== idUsuario) {
        if (locales.has(sujeto))
          throw new ConflictException('La identidad vinculada localmente pertenece a otra cuenta. Requiere revisión manual.');
        if (p.email?.toLowerCase() === correo.toLowerCase()) correoAjeno = true;
        continue;
      }
      if (!locales.has(sujeto) || p.blocked !== true ||
          p.identities?.length !== 1 || p.identities[0].connection !== cfg.conexion ||
          p.last_login || (p.logins_count !== 0 && !(p.logins_count === undefined && p.email_verified === false)))
        throw new ConflictException('El aprovisionamiento externo de la invitación no está confirmado como retirado y sin uso previo. Requiere revisión manual.');
    }
    return { correoAjeno };
  }

  async retirarCorreo(idUsuario: string, correo: string) {
    const cfg = this.opciones();
    const perfiles = (await (
      await this.management(
        'users-by-email?email=' + encodeURIComponent(correo),
      )
    ).json()) as PerfilAuth0[];
    if (!Array.isArray(perfiles))
      throw new ServiceUnavailableException(
        'Auth0 no pudo comprobar la identidad anterior.',
      );
    // Verificar el conjunto antes de bloquear una identidad, porque un
    // perfil vinculado también podría dar acceso a otras aplicaciones.
    const propias = perfiles.filter(perfil =>
      perfil?.app_metadata?.portal_usuario_id === idUsuario &&
      this.perteneceConexion(perfil, cfg.conexion));
    if (propias.length > 1 || propias.some(p =>
      !p.user_id.startsWith('auth0|') || p.identities!.length !== 1))
      throw new ConflictException('La identidad anterior tiene otros vínculos o es ambigua. Requiere revisión manual.');
    for (const perfil of propias) {
      if (!perfil.blocked)
        await this.management(
          'users/' + encodeURIComponent(perfil.user_id),
          'PATCH',
          { blocked: true },
        );
    }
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
