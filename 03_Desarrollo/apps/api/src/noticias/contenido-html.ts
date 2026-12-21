import sanitizeHtml from 'sanitize-html';
import { Parser } from 'htmlparser2';
import { normalizarYoutube } from './youtube';

function urlImagenSegura(valor: string | undefined) {
  if (
    valor &&
    /^\/api\/(?:multimedia\/imagenes\/[0-9a-f-]{36}\/contenido|publico\/imagenes\/[0-9a-f-]{36})$/i.test(
      valor,
    )
  )
    return true;
  if (!valor || !URL.canParse(valor)) return false;
  const url = new URL(valor);
  return (
    url.protocol === 'https:' &&
    url.hostname === 'res.cloudinary.com' &&
    !url.username &&
    !url.password &&
    !url.port
  );
}

export function sanearCuerpo(html: string) {
  return sanitizeHtml(html, {
    allowedTags: [
      'p',
      'h2',
      'h3',
      'h4',
      'strong',
      'b',
      'em',
      'i',
      'u',
      's',
      'ul',
      'ol',
      'li',
      'blockquote',
      'a',
      'br',
      'hr',
      'figure',
      'figcaption',
      'img',
      'iframe',
    ],
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      img: ['src', 'alt', 'data-recurso-id'],
      iframe: ['src', 'title', 'allowfullscreen', 'loading'],
    },
    allowedSchemes: ['https', 'http', 'mailto'],
    allowProtocolRelative: false,
    allowedIframeHostnames: ['www.youtube.com', 'www.youtube-nocookie.com'],
    allowIframeRelativeUrls: false,
    transformTags: {
      a: (_tag, atributos) => ({
        tagName: 'a',
        attribs: {
          ...atributos,
          ...(atributos.target === '_blank'
            ? { rel: 'noopener noreferrer' }
            : {}),
        },
      }),
      iframe: (_tag, atributos): sanitizeHtml.Tag => {
        try {
          return {
            tagName: 'iframe',
            attribs: {
              src: normalizarYoutube(atributos.src).embed_url,
              title: atributos.title || 'Vídeo de YouTube',
              loading: 'lazy',
              allowfullscreen: '',
            },
          };
        } catch {
          return { tagName: 'iframe', attribs: {} };
        }
      },
    },
    exclusiveFilter: (frame) =>
      (frame.tag === 'img' && !urlImagenSegura(frame.attribs.src)) ||
      (frame.tag === 'iframe' && !frame.attribs.src),
  });
}

export function analizarCuerpo(html: string | null) {
  let texto = '';
  const imagenes: {
    id: string | undefined;
    src: string;
    alt: string | undefined;
  }[] = [];
  const videos: string[] = [];
  const parser = new Parser(
    {
      ontext: (fragmento) => {
        texto += fragmento;
      },
      onopentag: (tag, atributos) => {
        if (tag === 'img')
          imagenes.push({
            id: atributos['data-recurso-id'],
            src: atributos.src,
            alt: atributos.alt,
          });
        if (tag === 'iframe' && atributos.src) videos.push(atributos.src);
      },
    },
    { decodeEntities: true },
  );
  parser.end(html ?? '');
  return {
    tieneTexto: texto.replace(/[\s\u200B-\u200D\uFEFF]/gu, '').length > 0,
    imagenes,
    videos,
  };
}
