import {
  Body,
  Delete,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { RequierePermiso } from '../acceso/acceso.guard';
import type { SolicitudConCuenta } from '../acceso/acceso.guard';
import { NoticiasService } from './noticias.service';
import {
  CrearBorradorDto,
  ModificarBorradorDto,
  ListarBorradoresDto,
  ListarMisTemasDto,
  EnviarRevisionDto,
  ConsultarHistorialDto,
} from './dto/borrador.dto';
import { GuardarImagenesVersionDto } from './dto/imagenes-version.dto';
import { ConfirmarPapeleraDto } from './dto/confirmar-papelera.dto';
import { CrearFirmaEditorialDto } from './dto/firma-editorial.dto';

@Controller('api/noticias')
@RequierePermiso('editar_noticias_propias')
export class NoticiasController {
  constructor(private readonly noticias: NoticiasService) {}

  @Get('mis-temas')
  listarMisTemas(
    @Req() req: SolicitudConCuenta,
    @Query() consulta: ListarMisTemasDto,
  ) {
    return this.noticias.listar(
      req.cuentaPortal.id_usuario,
      Number(consulta.pagina ?? 1),
      Number(consulta.limite ?? 20),
      consulta,
      false,
    );
  }

  @Get('papelera')
  listarPapelera(
    @Req() req: SolicitudConCuenta,
    @Query() consulta: ListarMisTemasDto,
  ) {
    return this.noticias.listar(
      req.cuentaPortal.id_usuario,
      Number(consulta.pagina ?? 1),
      Number(consulta.limite ?? 20),
      consulta,
      false,
      true,
    );
  }

  @Get('papelera/:id')
  consultarPapelera(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.noticias.consultarPapelera(req.cuentaPortal.id_usuario, id);
  }

  @Get('papelera/:id/historial')
  historialPapelera(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() consulta: ConsultarHistorialDto,
  ) {
    return this.noticias.consultarHistorial(
      req.cuentaPortal.id_usuario,
      id,
      Number(consulta.pagina ?? 1),
      Number(consulta.limite ?? 20),
      true,
    );
  }

  @Post(':id/papelera')
  @HttpCode(200)
  enviarPapelera(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: ConfirmarPapeleraDto,
  ) {
    return this.noticias.enviarPapelera(
      req.cuentaPortal.id_usuario,
      id,
      datos.id_version_noticia.toLowerCase(),
      datos.titulo_confirmacion,
    );
  }

  @Post(':id/restaurar')
  @HttpCode(200)
  restaurar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: ConfirmarPapeleraDto,
  ) {
    return this.noticias.restaurar(
      req.cuentaPortal.id_usuario,
      id,
      datos.id_version_noticia.toLowerCase(),
      datos.titulo_confirmacion,
    );
  }

  @Delete('papelera/:id')
  eliminarDefinitivamente(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: ConfirmarPapeleraDto,
  ) {
    return this.noticias.eliminarDefinitivamente(
      req.cuentaPortal.id_usuario,
      id,
      datos.id_version_noticia.toLowerCase(),
      datos.titulo_confirmacion,
    );
  }

  @Post(':id/enviar-revision')
  @HttpCode(200)
  @RequierePermiso('enviar_a_revision')
  enviarRevision(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: EnviarRevisionDto,
  ) {
    return this.noticias.enviarRevision(
      req.cuentaPortal.id_usuario,
      id,
      datos.id_version_noticia.toLowerCase(),
    );
  }

  @Get(':id/historial')
  consultarHistorial(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() consulta: ConsultarHistorialDto,
  ) {
    return this.noticias.consultarHistorial(
      req.cuentaPortal.id_usuario,
      id,
      Number(consulta.pagina ?? 1),
      Number(consulta.limite ?? 20),
    );
  }

  @Get('firmas')
  listarFirmas() {
    return this.noticias.listarFirmas();
  }

  @Post('firmas')
  crearFirma(
    @Req() req: SolicitudConCuenta,
    @Body() datos: CrearFirmaEditorialDto,
  ) {
    return this.noticias.crearFirma(req.cuentaPortal.id_usuario, datos);
  }

  @Get(':id/validacion-contenido')
  validarContenido(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.noticias.validarContenido(req.cuentaPortal.id_usuario, id);
  }

  @Post('borradores')
  crear(@Req() req: SolicitudConCuenta, @Body() datos: CrearBorradorDto) {
    return this.noticias.crear(req.cuentaPortal.id_usuario, datos);
  }

  @Get('borradores')
  listar(
    @Req() req: SolicitudConCuenta,
    @Query() consulta: ListarBorradoresDto,
  ) {
    return this.noticias.listar(
      req.cuentaPortal.id_usuario,
      Number(consulta.pagina ?? 1),
      Number(consulta.limite ?? 20),
      consulta,
    );
  }

  @Get(':id')
  consultar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.noticias.consultar(req.cuentaPortal.id_usuario, id);
  }

  @Patch(':id/borrador')
  modificar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: ModificarBorradorDto,
  ) {
    return this.noticias.modificar(req.cuentaPortal.id_usuario, id, datos);
  }

  @Get(':id/versiones/:idVersion/imagenes')
  consultarImagenes(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('idVersion', ParseUUIDPipe) idVersion: string,
  ) {
    return this.noticias.consultarImagenes(
      req.cuentaPortal.id_usuario,
      id,
      idVersion.toLowerCase(),
    );
  }

  @Put(':id/versiones/:idVersion/imagenes')
  guardarImagenes(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('idVersion', ParseUUIDPipe) idVersion: string,
    @Body() datos: GuardarImagenesVersionDto,
  ) {
    return this.noticias.guardarImagenes(
      req.cuentaPortal.id_usuario,
      id,
      idVersion.toLowerCase(),
      datos,
    );
  }
}
