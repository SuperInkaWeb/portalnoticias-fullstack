import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Req,
  StreamableFile,
} from '@nestjs/common';
import {
  RequierePermiso,
  type SolicitudConCuenta,
} from '../acceso/acceso.guard';
import { EntregaImagenService } from './entrega-imagen.service';
@Controller('api')
export class EntregaImagenController {
  constructor(private readonly entrega: EntregaImagenService) {}
  @Get('multimedia/imagenes/:id/contenido')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @RequierePermiso('consultar_multimedia')
  async privada(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const imagen = await this.entrega.obtener(id, req.cuentaPortal);
    return new StreamableFile(imagen.buffer, { type: imagen.tipo });
  }
  @Get('publico/imagenes/:id')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async publica(@Param('id', ParseUUIDPipe) id: string) {
    const imagen = await this.entrega.obtener(id);
    return new StreamableFile(imagen.buffer, { type: imagen.tipo });
  }
}
