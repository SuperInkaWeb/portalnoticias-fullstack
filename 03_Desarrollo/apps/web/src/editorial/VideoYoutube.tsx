import { urlVideo } from "./seguridad-html";
import "./video-youtube.css";

export function VideoYoutube({ src, titulo, className }: {
  src: string;
  titulo: string;
  className: string;
}) {
  const insercion = urlVideo(src);
  if (!insercion) return null;
  const enlace = insercion.replace("/embed/", "/watch?v=");
  return (
    <figure className="reproductor-youtube">
      <iframe
        className={className}
        src={insercion}
        title={titulo}
        loading="lazy"
        allow="encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-presentation"
      />
      <figcaption>
        <span>Si el vídeo no se reproduce aquí, puedes abrirlo en YouTube.</span>
        <a href={enlace} target="_blank" rel="noopener noreferrer">
          Ver en YouTube <span>(nueva pestaña)</span>
        </a>
      </figcaption>
    </figure>
  );
}
