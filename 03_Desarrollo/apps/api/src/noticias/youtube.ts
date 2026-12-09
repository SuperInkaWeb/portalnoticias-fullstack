import { BadRequestException } from '@nestjs/common';

export function normalizarYoutube(valor: string) {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    throw new BadRequestException('Introduce una URL válida de YouTube.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new BadRequestException(
      'El vídeo debe utilizar una URL HTTPS de YouTube.',
    );
  }
  let id: string | null = null;
  if (url.hostname === 'youtu.be') {
    id = /^\/([\w-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
  } else if (
    [
      'youtube.com',
      'www.youtube.com',
      'm.youtube.com',
      'www.youtube-nocookie.com',
    ].includes(url.hostname)
  ) {
    id =
      url.pathname === '/watch'
        ? url.searchParams.get('v')
        : (/^\/(?:embed|shorts|live)\/([\w-]{11})\/?$/.exec(
            url.pathname,
          )?.[1] ?? null);
  }
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) {
    throw new BadRequestException(
      'Selecciona un vídeo individual de YouTube, no una lista ni otro proveedor.',
    );
  }
  return {
    id,
    url: `https://www.youtube.com/watch?v=${id}`,
    embed_url: `https://www.youtube.com/embed/${id}`,
  };
}
