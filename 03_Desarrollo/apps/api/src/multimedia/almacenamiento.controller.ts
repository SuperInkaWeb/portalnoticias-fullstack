import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  RequierePermiso,
  type SolicitudConCuenta,
} from '../acceso/acceso.guard';
import { CuotasService } from './cuotas.service';
import { MultimediaService } from './multimedia.service';
import { CloudinaryService } from './cloudinary.service';
import {
  CambiarCuotaDto,
  ListarAlmacenamientoDto,
} from './dto/almacenamiento.dto';
@Controller('api/administracion/almacenamiento')
@RequierePermiso('gestionar_usuarios')
export class AlmacenamientoController {
  constructor(
    private readonly cuotas: CuotasService,
    private readonly multimedia: MultimediaService,
    private readonly cloudinary: CloudinaryService,
  ) {}
  @Get('cloudinary') usoCloudinary() {
    return this.cloudinary.consultarUso();
  }
  @Get() async listar(@Query() q: ListarAlmacenamientoDto) {
    await this.multimedia.reconciliar();
    return this.cuotas.administrar(q.buscar, q.filtro, q.pagina ?? 1);
  }
  @Get('portadas-incompatibles') portadas() {
    return this.cuotas.portadasIncompatibles();
  }
  @Patch(':id/cuota') cambiar(
    @Req() req: SolicitudConCuenta,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() datos: CambiarCuotaDto,
  ) {
    return this.cuotas.modificar(
      req.cuentaPortal.id_usuario,
      id,
      datos.limite_bytes,
      datos.confirmacion_nombre,
    );
  }
  @Post('reconciliar') reconciliar() {
    return this.multimedia.reconciliar();
  }
}
