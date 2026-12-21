import { BadRequestException, Body, Controller, Get, Header, Module, Param, Put, Req, StreamableFile, UploadedFiles, UseInterceptors, ValidationPipe } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { CloudinaryModule } from '../multimedia/cloudinary.module';
import { RequierePermiso, type SolicitudConCuenta } from '../acceso/acceso.guard';
import { AccesoModule } from '../acceso/acceso.module';
import { BaseDatosModule } from '../base-datos/base-datos.module';
import { ConfiguracionDto } from './configuracion.dto';
import { ConfiguracionService } from './configuracion.service';

@Controller('api/administracion/configuracion')
@RequierePermiso('gestionar_configuracion')
export class ConfiguracionController {
  constructor(private readonly servicio: ConfiguracionService) {}
  @Get() consultar() { return this.servicio.consultar(); }
  @Put() guardar(@Req() req: SolicitudConCuenta, @Body() datos: ConfiguracionDto) {
    return this.servicio.guardar(req.cuentaPortal.id_usuario, datos);
  }
  @Put('imagenes')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'logo', maxCount: 1 }, { name: 'favicon', maxCount: 1 }], {
    limits: { files: 2, fields: 1, fileSize: 1_000_000, fieldSize: 512_000 },
  }))
  async guardarImagenes(@Req() req: SolicitudConCuenta, @Body() cuerpo: { configuracion: string },
    @UploadedFiles() archivos: { logo?: Express.Multer.File[]; favicon?: Express.Multer.File[] }) {
    let json: unknown;
    try { json = JSON.parse(cuerpo.configuracion); } catch { throw new BadRequestException('Configuración inválida.'); }
    if (!json || typeof json !== 'object' || Array.isArray(json)) throw new BadRequestException('Configuración inválida.');
    const dto = await new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true })
      .transform(json, { type: 'body', metatype: ConfiguracionDto });
    return this.servicio.guardar(req.cuentaPortal.id_usuario, dto, archivos);
  }
}
@Controller('api/publico/configuracion')
export class ConfiguracionPublicaController {
  constructor(private readonly servicio: ConfiguracionService) {}
  @Get() consultar() { return this.servicio.consultar(); }
  @Get('imagenes/:nombre')
  @Header('Cache-Control', 'no-store')
  async imagen(@Param('nombre') nombre: string) {
    const { buffer, tipo } = await this.servicio.imagen(nombre);
    return new StreamableFile(buffer, { type: tipo });
  }
}
@Module({ imports: [BaseDatosModule, AccesoModule, CloudinaryModule], controllers: [ConfiguracionController, ConfiguracionPublicaController], providers: [ConfiguracionService] })
export class ConfiguracionModule {}
