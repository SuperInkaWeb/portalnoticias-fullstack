import { createContext, useEffect, useState } from 'react';
import { solicitarApi } from '../cliente-http';
import { inicial, type Configuracion } from './modelos';
export const ConfiguracionPublicaContext = createContext(inicial);

export function useConfiguracionPublica() {
  const [datos, setDatos] = useState(inicial);
  useEffect(() => {
    const c = new AbortController();
    void solicitarApi('/api/publico/configuracion', { signal: c.signal, privada: false }).then(async r => {
      if (!r.ok) throw new Error();
      const d = await r.json() as Configuracion;
      if (!c.signal.aborted && typeof d.nombre_portal === 'string' && Array.isArray(d.enlaces_sociales)) setDatos(d);
    }).catch(() => {});
    return () => c.abort();
  }, []);
  useEffect(() => {
    const idioma = document.documentElement.lang;
    document.documentElement.lang = datos.idioma;
    let icono = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const anterior = icono?.getAttribute('href');
    const creado = !icono && !!datos.favicon_url;
    if (datos.favicon_url) {
      if (!icono) { icono = document.createElement('link'); icono.rel = 'icon'; document.head.append(icono); }
      icono.href = datos.favicon_url;
    }
    return () => { document.documentElement.lang = idioma; if (creado) icono?.remove(); else if (icono && anterior !== null && anterior !== undefined) icono.setAttribute('href', anterior); };
  }, [datos.idioma, datos.favicon_url]);
  return datos;
}
export function LogoPortal({ url }: { url: string | null }) {
  const [fallo, setFallo] = useState(false);
  useEffect(() => setFallo(false), [url]);
  return url && !fallo ? <img src={url} alt="" style={{ maxWidth: 120, maxHeight: 60, objectFit: 'contain' }} onError={() => setFallo(true)} /> : <span className="sello-publico" aria-hidden="true">PN</span>;
}
