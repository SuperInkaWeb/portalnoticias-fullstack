import { auth } from 'express-openid-connect';
import type { CookieOptions, RequestHandler } from 'express';
import type { AccesoService } from './acceso/acceso.service';

const NOMBRE_COOKIE_SESION = 'appSession';

export function crearMiddlewareOidc(acceso: AccesoService): RequestHandler {
  const oidc = auth({
    issuerBaseURL: process.env.AUTH0_ISSUER_BASE_URL,
    clientID: process.env.AUTH0_CLIENT_ID,
    clientSecret: process.env.AUTH0_CLIENT_SECRET,
    baseURL: process.env.AUTH0_BASE_URL,
    secret: process.env.AUTH0_SESSION_SECRET,
    authRequired: false,
    getLoginState: () => ({ returnTo: '/#personal' }),
    idpLogout: true,
    afterCallback: async (req, _res, session) => {
      const claims = req.oidc.idTokenClaims;
      if (claims?.iss && claims.sub && session.id_token) {
        await acceso.registrarSesion(
          claims.iss,
          claims.sub,
          session.id_token,
          claims.email_verified === true,
          typeof claims.email === 'string' ? claims.email : undefined,
        );
      }
      return session;
    },
    session: {
      name: NOMBRE_COOKIE_SESION,
      rolling: true,
      rollingDuration: 30 * 60,
      absoluteDuration: 8 * 60 * 60,
      cookie: {
        httpOnly: true,
        sameSite: 'Lax',
      },
    },
    authorizationParams: {
      response_type: 'code',
      response_mode: 'query',
      scope: 'openid profile email',
    },
    routes: {
      login: '/api/auth/login',
      callback: '/api/auth/callback',
      logout: false,
      postLogoutRedirect: '/',
    },
  });
  return (req, res, next) => {
    // El SDK comprueba la vigencia con rollingDuration al leer cada cookie.
    // En el sondeo se conserva esa verificación, pero no se emite una cookie nueva.
    if (
      (req.method === 'GET' || req.method === 'HEAD') &&
      /^\/api\/notificaciones\/contador\/?$/i.test(req.path)
    ) {
      const escribirCookie = res.cookie.bind(res);
      res.cookie = (
        nombre: string,
        valor: string | object,
        opciones?: CookieOptions,
      ) => {
        if (nombre === NOMBRE_COOKIE_SESION || /^appSession\.\d+$/.test(nombre))
          return res;
        return escribirCookie(nombre, valor, opciones ?? {});
      };
    }
    return oidc(req, res, next);
  };
}
