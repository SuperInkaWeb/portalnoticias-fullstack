import { useContext, useEffect } from "react";
import { ConfiguracionPublicaContext } from "../configuracion/publica";

type Metadatos = {
  titulo: string;
  descripcion: string;
  noIndexar?: boolean;
  imagen?: string;
  publicada?: string;
};

// Metadatos básicos de la SPA: se restauran al salir hacia el panel privado.
export function useMetadatosPublicos({
  titulo,
  descripcion,
  noIndexar = false,
  imagen,
  publicada,
}: Metadatos) {
  const { nombre_portal } = useContext(ConfiguracionPublicaContext);
  useEffect(() => {
    const tituloAnterior = document.title;
    document.title = titulo + " · " + nombre_portal;
    const restaurar: (() => void)[] = [];
    const meta = (
      atributo: "name" | "property",
      clave: string,
      valor?: string,
    ) => {
      const anterior = document.head.querySelector<HTMLMetaElement>(
        `meta[${atributo}="${clave}"]`,
      );
      const contenidoAnterior = anterior?.getAttribute("content");
      const nodo = anterior ?? document.createElement("meta");
      nodo.setAttribute(atributo, clave);
      if (valor) {
        nodo.content = valor;
        if (!anterior) document.head.append(nodo);
      } else nodo.remove();
      restaurar.push(() => {
        if (!anterior) nodo.remove();
        else {
          if (contenidoAnterior === null) nodo.removeAttribute("content");
          else nodo.setAttribute("content", contenidoAnterior ?? "");
          if (!nodo.isConnected) document.head.append(nodo);
        }
      });
    };
    meta("name", "description", descripcion);
    meta("name", "robots", noIndexar ? "noindex, nofollow" : "index, follow");
    meta("property", "og:title", titulo);
    meta("property", "og:description", descripcion);
    meta("property", "og:type", publicada ? "article" : "website");
    meta("property", "og:url", window.location.href);
    meta(
      "property",
      "og:image",
      imagen ? new URL(imagen, window.location.origin).href : undefined,
    );
    meta("property", "article:published_time", publicada);
    return () => {
      document.title = tituloAnterior;
      restaurar.forEach((accion) => accion());
    };
  }, [titulo, descripcion, noIndexar, imagen, publicada, nombre_portal]);
}
