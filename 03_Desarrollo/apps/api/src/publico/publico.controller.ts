import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ListarPublicacionesDto } from './dto/listar-publicaciones.dto';
import { PublicoService } from './publico.service';

@Controller('api/publico/noticias')
export class PublicoController {
  constructor(private readonly publico: PublicoService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  listar(@Query() consulta: ListarPublicacionesDto) {
    return this.publico.listar(consulta);
  }

  @Get(':slug')
  @Header('Cache-Control', 'no-store')
  consultar(@Param('slug') slug: string) {
    return this.publico.consultar(slug);
  }
}

@Controller('api/publico')
export class PortadaPublicaController {
  constructor(private readonly publico: PublicoService) {}

  @Get('portada')
  @Header('Cache-Control', 'no-store')
  portada() {
    return this.publico.portada();
  }
}
