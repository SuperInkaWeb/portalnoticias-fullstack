import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AccesoService } from './acceso.service';
import { CLAVE_PERMISO, permisosDelRol } from './permisos';
import type { Permiso } from './permisos';

const CLAVE_SIN_RENOVACION = 'sinRenovarActividad';
export const SinRenovarActividad = () => SetMetadata(CLAVE_SIN_RENOVACION, true);
export type SolicitudConCuenta = Request & {
  cuentaPortal: Awaited<ReturnType<AccesoService['consultarCuenta']>>;
};

@Injectable()
export class AccesoGuard implements CanActivate {
  constructor(
    private readonly acceso: AccesoService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const solicitud = contexto.switchToHttp().getRequest<SolicitudConCuenta>();
    const claims = solicitud.oidc?.idTokenClaims;
    const token = solicitud.oidc?.idToken;

    if (
      !solicitud.oidc?.isAuthenticated() ||
      !claims?.iss ||
      !claims.sub ||
      !token
    ) {
      throw new UnauthorizedException('Primero inicia sesión.');
    }

    const cuenta = await this.acceso.consultarCuenta(
      claims.iss,
      claims.sub,
      token,
      !this.reflector.getAllAndOverride<boolean>(CLAVE_SIN_RENOVACION, [
        contexto.getHandler(), contexto.getClass(),
      ]),
    );
    const permiso = this.reflector.getAllAndOverride<Permiso>(CLAVE_PERMISO, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    const permisos = permisosDelRol(cuenta.rol);

    if (!permisos.length || (permiso && !permisos.includes(permiso))) {
      throw new ForbiddenException('Tu rol no permite realizar esta acción.');
    }

    solicitud.cuentaPortal = cuenta;
    return true;
  }
}

export function RequierePermiso(permiso: Permiso) {
  return applyDecorators(
    UseGuards(AccesoGuard),
    SetMetadata(CLAVE_PERMISO, permiso),
  );
}
