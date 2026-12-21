import {
  Controller,
  Get,
  Post,
  Delete,
  Req,
  Query,
  Param,
  Body,
  ParseUUIDPipe,
  HttpCode,
} from '@nestjs/common';
import { RequierePermiso } from '../acceso/acceso.guard';
import type { SolicitudConCuenta } from '../acceso/acceso.guard';
import { NoticiasService } from './noticias.service';
import { ListarMisTemasDto } from './dto/borrador.dto';
import { ConfirmarPapeleraDto } from './dto/confirmar-papelera.dto';
@Controller('api/administracion/noticias')
@RequierePermiso('gestionar_publicaciones')
export class AdministracionNoticiasController {
  constructor(private readonly noticias: NoticiasService) {}
  @Get()
  listar(@Req() req: SolicitudConCuenta, @Query() q: ListarMisTemasDto) {
    return this.noticias.listar(
      req.cuentaPortal.id_usuario,
      Number(q.pagina ?? 1),
      Number(q.limite ?? 20),
      q,
      false,
      false,
      true,
    );
  }
  @Get('papelera')
  papelera(@Req() req: SolicitudConCuenta, @Query() q: ListarMisTemasDto) {
    return this.noticias.listar(
      req.cuentaPortal.id_usuario,
      Number(q.pagina ?? 1),
      Number(q.limite ?? 20),
      q,
      false,
      true,
      true,
    );
  }
  @Post(':id/papelera')
  @HttpCode(200)
  retirar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: ConfirmarPapeleraDto,
  ) {
    return this.noticias.enviarPapelera(
      req.cuentaPortal.id_usuario,
      id,
      d.id_version_noticia.toLowerCase(),
      d.titulo_confirmacion,
      true,
    );
  }
  @Delete('papelera/:id')
  eliminar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: ConfirmarPapeleraDto,
  ) {
    return this.noticias.eliminarDefinitivamente(
      req.cuentaPortal.id_usuario,
      id,
      d.id_version_noticia.toLowerCase(),
      d.titulo_confirmacion,
      true,
    );
  }
}
