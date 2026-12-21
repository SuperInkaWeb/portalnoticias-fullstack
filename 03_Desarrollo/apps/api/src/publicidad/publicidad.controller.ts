import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  RequierePermiso,
  type SolicitudConCuenta,
} from '../acceso/acceso.guard';
import { MAXIMO_IMAGEN_BYTES } from '../multimedia/limites-multimedia';
import {
  BannerDto,
  EliminarBannerDto,
  EstadoBannerDto,
  ModoPublicidadDto,
} from './publicidad.dto';
import { PublicidadService } from './publicidad.service';

const bannerArchivo = FileInterceptor('archivo', {
  limits: {
    fileSize: MAXIMO_IMAGEN_BYTES + 1,
    files: 1,
    fields: 8,
    fieldSize: 4096,
  },
});

@Controller('api/administracion/publicidad')
@RequierePermiso('gestionar_publicidad')
export class PublicidadController {
  constructor(private readonly publicidad: PublicidadService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  listar() {
    return this.publicidad.administrar();
  }

  @Post('banners')
  @UseInterceptors(bannerArchivo)
  crear(
    @Req() req: SolicitudConCuenta,
    @Body() dto: BannerDto,
    @UploadedFile() archivo?: Express.Multer.File,
  ) {
    return this.publicidad.guardar(req.cuentaPortal.id_usuario, dto, archivo);
  }

  @Patch('banners/:id')
  @UseInterceptors(bannerArchivo)
  editar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BannerDto,
    @UploadedFile() archivo?: Express.Multer.File,
  ) {
    return this.publicidad.guardar(
      req.cuentaPortal.id_usuario,
      dto,
      archivo,
      id,
    );
  }

  @Patch('banners/:id/estado')
  estado(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EstadoBannerDto,
  ) {
    return this.publicidad.cambiarEstado(
      req.cuentaPortal.id_usuario,
      id,
      dto.activo,
    );
  }

  @Delete('banners/:id')
  eliminar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EliminarBannerDto,
  ) {
    return this.publicidad.eliminar(
      req.cuentaPortal.id_usuario,
      id,
      dto.nombre_banner,
    );
  }

  @Put('espacios/:ubicacion')
  configurar(
    @Req() req: SolicitudConCuenta,
    @Param('ubicacion') ubicacion: string,
    @Body() dto: ModoPublicidadDto,
  ) {
    return this.publicidad.configurar(
      req.cuentaPortal.id_usuario,
      ubicacion,
      dto,
    );
  }

  @Get('imagenes/:id')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'no-store')
  async imagen(@Param('id', ParseUUIDPipe) id: string) {
    const { buffer, tipo } = await this.publicidad.imagen(id, true);
    return new StreamableFile(buffer, { type: tipo });
  }
}

@Controller('api/publico/publicidad')
export class PublicidadPublicaController {
  constructor(private readonly publicidad: PublicidadService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  vigentes() {
    return this.publicidad.vigentes();
  }

  @Get('imagenes/:id')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'no-store')
  async imagen(@Param('id', ParseUUIDPipe) id: string) {
    const { buffer, tipo } = await this.publicidad.imagen(id, false);
    return new StreamableFile(buffer, { type: tipo });
  }
}
