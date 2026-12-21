import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { mergeMap } from 'rxjs';
import { PrismaService } from '../base-datos/prisma.service';

// Se conservan los localizadores del proveedor únicamente en el servidor.
export function ocultarLocalizadores(
  valor: unknown,
  ubicaciones = new Map<string, string>(),
): unknown {
  if (
    valor instanceof Date ||
    valor instanceof StreamableFile ||
    Buffer.isBuffer(valor)
  )
    return valor;
  if (typeof valor === 'string') {
    let texto = valor;
    for (const [url, id] of ubicaciones)
      texto = texto.split(url).join(`/api/multimedia/imagenes/${id}/contenido`);
    return texto.replace(/https:\/\/res\.cloudinary\.com\/[^\s"'<>]+/g, '');
  }
  if (Array.isArray(valor))
    return valor.map((v) => ocultarLocalizadores(v, ubicaciones));
  if (!valor || typeof valor !== 'object') return valor;
  const objeto = valor as Record<string, unknown>;
  const salida = Object.fromEntries(
    Object.entries(objeto).map(([k, v]) => [
      k,
      ocultarLocalizadores(v, ubicaciones),
    ]),
  );
  if (
    objeto.tipo === 'imagen' &&
    typeof objeto.id_recurso_multimedia === 'string'
  ) {
    salida.ubicacion = `/api/multimedia/imagenes/${objeto.id_recurso_multimedia}/contenido`;
    delete salida.identificador_externo;
    delete salida.espacio_proveedor;
    delete salida.entrega_proveedor;
  }
  return salida;
}
@Injectable()
export class PrivacidadImagenesInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}
  intercept(_contexto: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      mergeMap(async (valor: unknown) => {
        if (valor instanceof StreamableFile) return valor;
        const texto = JSON.stringify(valor);
        const urls = [
          ...new Set(
            texto?.match(/https:\/\/res\.cloudinary\.com\/[^\s"'<>\\]+/g) ?? [],
          ),
        ];
        const recursos = urls.length
          ? await this.prisma.recursoMultimedia.findMany({
              where: { tipo: 'imagen', ubicacion: { in: urls } },
              select: { ubicacion: true, id_recurso_multimedia: true },
            })
          : [];
        return ocultarLocalizadores(
          valor,
          new Map(
            recursos
              .filter((r) => r.ubicacion)
              .map((r) => [r.ubicacion!, r.id_recurso_multimedia]),
          ),
        );
      }),
    );
  }
}
