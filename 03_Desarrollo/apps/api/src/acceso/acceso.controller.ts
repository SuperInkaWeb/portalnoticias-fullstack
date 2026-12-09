import { Controller, Get, Header, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AccesoGuard } from './acceso.guard';
import type { SolicitudConCuenta } from './acceso.guard';
import { AccesoService } from './acceso.service';

@Controller('api/auth')
export class AccesoController {
  constructor(private readonly acceso: AccesoService) {}

  @Get('sesion')
  @Header('Cache-Control', 'no-store')
  @UseGuards(AccesoGuard)
  consultarSesion(@Req() req: SolicitudConCuenta) {
    return {
      autenticado: true,
      nombre: req.cuentaPortal.nombre,
      rol: req.cuentaPortal.rol,
    };
  }

  @Get('logout')
  async cerrarSesion(@Req() req: Request, @Res() res: Response) {
    const idToken = req.oidc?.idToken;
    if (idToken) await this.acceso.cerrarSesion(idToken);
    return res.oidc.logout({ returnTo: '/' });
  }
}
