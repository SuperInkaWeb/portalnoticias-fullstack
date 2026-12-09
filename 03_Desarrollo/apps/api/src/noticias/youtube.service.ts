import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { Parser } from 'htmlparser2';
import { normalizarYoutube } from './youtube';

@Injectable()
export class YoutubeService {
  async verificar(valor: string) {
    const video = normalizarYoutube(valor);
    const endpoint = new URL('https://www.youtube.com/oembed');
    endpoint.searchParams.set('url', video.url);
    endpoint.searchParams.set('format', 'json');
    try {
      const respuesta = await fetch(endpoint, {
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      if (respuesta.status >= 500 || respuesta.status === 429)
        throw new BadGatewayException(
          'YouTube no está disponible para comprobar el vídeo.',
        );
      if (!respuesta.ok)
        throw new BadRequestException(
          'El vídeo no está disponible para su inserción mediante YouTube.',
        );
      const datos: unknown = await respuesta.json();
      if (
        !datos ||
        typeof datos !== 'object' ||
        !('html' in datos) ||
        typeof datos.html !== 'string' ||
        !('type' in datos) ||
        datos.type !== 'video'
      ) {
        throw new BadGatewayException(
          'YouTube devolvió una respuesta no válida.',
        );
      }
      let insercionValida = false;
      const parser = new Parser({
        onopentag: (tag, atributos) => {
          if (tag !== 'iframe' || !atributos.src) return;
          try {
            insercionValida ||=
              normalizarYoutube(atributos.src).id === video.id;
          } catch {
            /* Respuesta sin inserción reconocida. */
          }
        },
      });
      parser.end(datos.html);
      if (!insercionValida)
        throw new BadRequestException(
          'YouTube no confirmó una inserción válida para ese vídeo.',
        );
      const autor =
        'author_name' in datos && typeof datos.author_name === 'string'
          ? datos.author_name.trim()
          : null;
      return { ...video, autor, verificado_en: new Date().toISOString() };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new BadGatewayException(
        'No se pudo comprobar el vídeo con YouTube. Inténtalo de nuevo.',
      );
    }
  }
}
