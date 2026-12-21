import DOMPurify from "dompurify";
export function urlImagen(
  valor: string | null | undefined,
): string | undefined {
  if (
    valor &&
    /^\/api\/(?:multimedia\/imagenes\/[0-9a-f-]{36}\/contenido|publico\/imagenes\/[0-9a-f-]{36})$/i.test(
      valor,
    )
  )
    return valor;
  try {
    const url = new URL(valor ?? "");
    return url.protocol === "https:" &&
      url.hostname === "res.cloudinary.com" &&
      !url.username &&
      !url.password &&
      !url.port
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}
export function urlVideo(valor: string | null | undefined): string | undefined {
  try {
    const u = new URL(valor ?? "");
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      ![
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "youtu.be",
        "www.youtube-nocookie.com",
      ].includes(u.hostname)
    )
      return;
    const id =
      u.hostname === "youtu.be"
        ? u.pathname.slice(1)
        : u.pathname === "/watch"
          ? u.searchParams.get("v")
          : u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})$/)?.[1];
    return id && /^[\w-]{11}$/.test(id)
      ? "https://www.youtube.com/embed/" + id
      : undefined;
  } catch {
    return undefined;
  }
}
export function htmlSeguro(html: string) {
  const fragmento = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      "p",
      "h2",
      "h3",
      "h4",
      "strong",
      "b",
      "em",
      "i",
      "u",
      "s",
      "ul",
      "ol",
      "li",
      "blockquote",
      "a",
      "br",
      "hr",
      "figure",
      "figcaption",
      "img",
      "iframe",
    ],
    ALLOWED_ATTR: [
      "href",
      "title",
      "target",
      "rel",
      "src",
      "alt",
      "data-recurso-id",
      "allowfullscreen",
      "loading",
    ],
    ALLOW_DATA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  });
  fragmento.querySelectorAll("img").forEach((img) => {
    const src = urlImagen(img.getAttribute("src"));
    if (src) img.setAttribute("src", src);
    else img.remove();
  });
  fragmento.querySelectorAll("iframe").forEach((video) => {
    const src = urlVideo(video.getAttribute("src"));
    if (src) {
      video.setAttribute("src", src);
      video.setAttribute("loading", "lazy");
      video.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      video.setAttribute("allowfullscreen", "");
      video.setAttribute(
        "allow",
        "encrypted-media; picture-in-picture; fullscreen",
      );
      video.setAttribute(
        "sandbox",
        "allow-scripts allow-same-origin allow-presentation",
      );
      video.setAttribute(
        "title",
        video.getAttribute("title") || "Vídeo de YouTube",
      );
    } else video.remove();
  });
  fragmento
    .querySelectorAll("a")
    .forEach((a) => a.setAttribute("rel", "noopener noreferrer"));
  const contenedor = document.createElement("div");
  contenedor.append(fragmento);
  return contenedor.innerHTML;
}
