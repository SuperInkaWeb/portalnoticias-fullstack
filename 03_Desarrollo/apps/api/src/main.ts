import { NestFactory } from '@nestjs/core';
import { auth } from 'express-openid-connect';
import { AccesoService } from './acceso/acceso.service';
import { AppModule } from './app.module';
import { configurarApi } from './configurar-api';
import { configurarFrontend } from './configurar-frontend';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configurarApi(app);
  const acceso = app.get(AccesoService);
  app.use(
    auth({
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
          );
        }
        return session;
      },
      session: {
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
    }),
  );
  configurarFrontend(app);
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
