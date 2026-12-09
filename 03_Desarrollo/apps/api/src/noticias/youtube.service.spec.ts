import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { normalizarYoutube } from './youtube';
import { YoutubeService } from './youtube.service';

describe('Referencias YouTube', () => {
  afterEach(() => jest.restoreAllMocks());
  it.each([
    'https://www.youtube.com/watch?v=M7lc1UVf-VE&t=10',
    'https://youtu.be/M7lc1UVf-VE',
    'https://www.youtube.com/shorts/M7lc1UVf-VE',
    'https://www.youtube-nocookie.com/embed/M7lc1UVf-VE',
  ])('normaliza %s', (url) => {
    expect(normalizarYoutube(url)).toMatchObject({
      id: 'M7lc1UVf-VE',
      url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    });
  });
  it.each([
    'http://www.youtube.com/watch?v=M7lc1UVf-VE',
    'https://youtube.com.evil.example/watch?v=M7lc1UVf-VE',
    'https://evil@youtube.com/watch?v=M7lc1UVf-VE',
    'https://www.youtube.com/playlist?list=PL1',
    'https://youtu.be/corto',
    'javascript:alert(1)',
    'https://vimeo.com/123',
  ])('rechaza %s', (url) => {
    expect(() => normalizarYoutube(url)).toThrow(BadRequestException);
  });
  it('comprueba oEmbed sin API key y reconoce la inserción del vídeo solicitado', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          type: 'video',
          html: '<iframe src="https://www.youtube.com/embed/M7lc1UVf-VE?feature=oembed"></iframe>',
          author_name: 'Canal de prueba',
        }),
        { status: 200 },
      ),
    );
    expect(
      await new YoutubeService().verificar('https://youtu.be/M7lc1UVf-VE'),
    ).toMatchObject({ id: 'M7lc1UVf-VE', autor: 'Canal de prueba' });
    const destino = fetchMock.mock.calls[0][0];
    expect(destino instanceof URL ? destino.href : destino).toMatch(
      /^https:\/\/www\.youtube\.com\/oembed\?/,
    );
  });
  it.each([404, 401, 403])(
    'rechaza un vídeo no disponible: HTTP %s',
    async (status) => {
      jest
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response('', { status }));
      await expect(
        new YoutubeService().verificar('https://youtu.be/M7lc1UVf-VE'),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );
  it('controla fallos de red y respuestas manipuladas sin aceptar una inserción diferente', async () => {
    const mock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('fallo de red'));
    await expect(
      new YoutubeService().verificar('https://youtu.be/M7lc1UVf-VE'),
    ).rejects.toBeInstanceOf(BadGatewayException);
    mock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          type: 'video',
          html: '<iframe src="https://evil.example/embed/M7lc1UVf-VE"></iframe>',
        }),
        { status: 200 },
      ),
    );
    await expect(
      new YoutubeService().verificar('https://youtu.be/M7lc1UVf-VE'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
