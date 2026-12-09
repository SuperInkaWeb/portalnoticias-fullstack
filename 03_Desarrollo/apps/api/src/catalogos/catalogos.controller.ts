import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Delete,
  Req,
} from '@nestjs/common';
import { RequierePermiso } from '../acceso/acceso.guard';
import { CatalogosService } from './catalogos.service';
import type { SolicitudConCuenta } from '../acceso/acceso.guard';
import { EliminarCatalogoDto } from './dto/eliminar-catalogo.dto';
import {
  CrearEtiquetaDto,
  ModificarEtiquetaDto,
  ListarEtiquetasConsultaDto,
} from './dto/guardar-etiqueta.dto';
import { ListarSeccionesConsultaDto } from './dto/listar-secciones-consulta.dto';
import {
  CrearSeccionDto,
  ModificarSeccionDto,
} from './dto/guardar-seccion.dto';
import {
  CrearCategoriaDto,
  ModificarCategoriaDto,
  ListarCategoriasConsultaDto,
} from './dto/guardar-categoria.dto';

@Controller('api/catalogos')
export class CatalogosController {
  constructor(private readonly catalogos: CatalogosService) {}

  @Delete('secciones/:id')
  @RequierePermiso('gestionar_catalogos')
  eliminarSeccion(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: EliminarCatalogoDto,
  ) {
    return this.catalogos.eliminar(
      req.cuentaPortal.id_usuario,
      'seccion',
      id,
      datos.nombre_confirmacion,
    );
  }

  @Delete('categorias/:id')
  @RequierePermiso('gestionar_catalogos')
  eliminarCategoria(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: EliminarCatalogoDto,
  ) {
    return this.catalogos.eliminar(
      req.cuentaPortal.id_usuario,
      'categoria',
      id,
      datos.nombre_confirmacion,
    );
  }

  @Delete('etiquetas/:id')
  @RequierePermiso('gestionar_catalogos')
  eliminarEtiqueta(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: EliminarCatalogoDto,
  ) {
    return this.catalogos.eliminar(
      req.cuentaPortal.id_usuario,
      'etiqueta',
      id,
      datos.nombre_confirmacion,
    );
  }

  @Get('secciones')
  listarSecciones(@Query() consulta: ListarSeccionesConsultaDto) {
    return this.catalogos.listarSecciones(
      consulta.limite === undefined ? undefined : Number(consulta.limite),
    );
  }

  @Get('etiquetas')
  listarEtiquetas(@Query() consulta: ListarEtiquetasConsultaDto) {
    return this.catalogos.listarEtiquetas(
      consulta.limite === undefined ? undefined : Number(consulta.limite),
      consulta.buscar,
    );
  }

  @Get('administracion/etiquetas')
  @RequierePermiso('gestionar_catalogos')
  listarEtiquetasAdministracion(@Query() consulta: ListarEtiquetasConsultaDto) {
    return this.catalogos.listarEtiquetas(
      consulta.limite === undefined ? undefined : Number(consulta.limite),
      consulta.buscar,
      true,
    );
  }

  @Get('etiquetas/:id')
  @RequierePermiso('gestionar_catalogos')
  consultarEtiqueta(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalogos.consultarEtiqueta(id);
  }

  @Post('etiquetas')
  @RequierePermiso('gestionar_catalogos')
  crearEtiqueta(@Body() datos: CrearEtiquetaDto) {
    return this.catalogos.crearEtiqueta(datos);
  }

  @Patch('etiquetas/:id')
  @RequierePermiso('gestionar_catalogos')
  modificarEtiqueta(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: ModificarEtiquetaDto,
  ) {
    return this.catalogos.modificarEtiqueta(id, datos);
  }

  @Get('administracion/secciones')
  @RequierePermiso('gestionar_catalogos')
  listarSeccionesAdministracion(@Query() consulta: ListarSeccionesConsultaDto) {
    return this.catalogos.listarSeccionesAdministracion(
      consulta.limite === undefined ? undefined : Number(consulta.limite),
    );
  }

  @Get('secciones/:id')
  @RequierePermiso('gestionar_catalogos')
  consultarSeccion(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalogos.consultarSeccion(id);
  }

  @Post('secciones')
  @RequierePermiso('gestionar_catalogos')
  crearSeccion(@Body() datos: CrearSeccionDto) {
    return this.catalogos.crearSeccion(datos);
  }

  @Patch('secciones/:id')
  @RequierePermiso('gestionar_catalogos')
  modificarSeccion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: ModificarSeccionDto,
  ) {
    return this.catalogos.modificarSeccion(id, datos);
  }

  @Get('categorias')
  listarCategorias(@Query() consulta: ListarCategoriasConsultaDto) {
    return this.catalogos.listarCategorias(
      consulta.limite === undefined ? undefined : Number(consulta.limite),
      consulta.id_seccion,
    );
  }

  @Get('administracion/categorias')
  @RequierePermiso('gestionar_catalogos')
  listarCategoriasAdministracion(
    @Query() consulta: ListarCategoriasConsultaDto,
  ) {
    return this.catalogos.listarCategorias(
      consulta.limite === undefined ? undefined : Number(consulta.limite),
      consulta.id_seccion,
      true,
    );
  }

  @Get('categorias/:id')
  @RequierePermiso('gestionar_catalogos')
  consultarCategoria(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalogos.consultarCategoria(id);
  }

  @Post('categorias')
  @RequierePermiso('gestionar_catalogos')
  crearCategoria(@Body() datos: CrearCategoriaDto) {
    return this.catalogos.crearCategoria(datos);
  }

  @Patch('categorias/:id')
  @RequierePermiso('gestionar_catalogos')
  modificarCategoria(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: ModificarCategoriaDto,
  ) {
    return this.catalogos.modificarCategoria(id, datos);
  }
}
