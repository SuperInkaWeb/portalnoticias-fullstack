import { EliminarImagenDto } from './dto/almacenamiento.dto';
import {
  Body,
  Controller,
  Get,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { RequierePermiso } from '../acceso/acceso.guard';
import type { SolicitudConCuenta } from '../acceso/acceso.guard';
import { ListarImagenesDto } from './dto/listar-imagenes.dto';
import { SubirImagenDto } from './dto/subir-imagen.dto';
import { MultimediaService } from './multimedia.service';
import { MAXIMO_IMAGEN_BYTES } from './limites-multimedia';
import { validarImagen } from './validar-imagen';
@Controller('api/multimedia')
export class MultimediaController {
  constructor(private readonly multimedia: MultimediaService) {}

  @Get('almacenamiento')
  @RequierePermiso('editar_noticias_propias')
  async almacenamiento(@Req() req: SolicitudConCuenta) {
    await this.multimedia.reconciliar(req.cuentaPortal.id_usuario);
    return this.multimedia.almacenamiento(req.cuentaPortal.id_usuario);
  }

  @Delete('imagenes/:id')
  @RequierePermiso('editar_noticias_propias')
  eliminar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: EliminarImagenDto,
  ) {
    return this.multimedia.eliminar(
      req.cuentaPortal.id_usuario,
      id,
      datos.confirmacion,
    );
  }

  @Post('imagenes')
  @RequierePermiso('editar_noticias_propias')
  @UseInterceptors(
    FileInterceptor('archivo', {
      limits: {
        fileSize: MAXIMO_IMAGEN_BYTES,
        files: 1,
        fields: 2,
        fieldSize: 4096,
      },
    }),
  )
  subir(
    @Req() req: SolicitudConCuenta,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @Body() datos: SubirImagenDto,
  ) {
    return this.multimedia.subir(
      req.cuentaPortal.id_usuario,
      archivo,
      datos.credito_origen,
      datos.id_operacion,
    );
  }

  @Get('imagenes')
  @RequierePermiso('consultar_multimedia')
  listar(@Req() req: SolicitudConCuenta, @Query() consulta: ListarImagenesDto) {
    return this.multimedia.listar(
      req.cuentaPortal.id_usuario,
      consulta.pagina ?? 1,
      consulta.limite ?? 20,
    );
  }

  @Get('imagenes/:id')
  @RequierePermiso('consultar_multimedia')
  consultar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.multimedia.consultar(req.cuentaPortal.id_usuario, id);
  }

  @Post('imagenes/validar')
  @HttpCode(200)
  @RequierePermiso('editar_noticias_propias')
  @UseInterceptors(
    FileInterceptor('archivo', {
      limits: {
        fileSize: MAXIMO_IMAGEN_BYTES,
        files: 1,
        fields: 0,
      },
    }),
  )
  async validar(@UploadedFile() archivo: Express.Multer.File | undefined) {
    const metadatos = await validarImagen(archivo);

    return {
      valida: true,
      ...metadatos,
    };
  }
}
