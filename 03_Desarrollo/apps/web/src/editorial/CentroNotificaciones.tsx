import { useEffect, useState } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import { SolicitudesEditoriales } from "./SolicitudesEditoriales";
import { IconoPanel } from "../PanelInicio";
import "./notificaciones.css";

type Aviso = { id_notificacion: string; tipo: string; mensaje: string; creada_en: string; leida_en: string | null; href: string | null };
type Listado = { elementos: Aviso[]; total_paginas: number; no_leidas: number };
const titulos: Record<string, string> = {
  solicitud_editorial_resuelta: "Solicitud resuelta",
  solicitud_editorial_cancelada: "Solicitud cancelada",
  destacado_programado_omitido: "Conflicto de destacado",
};

export function CentroNotificaciones({ solicitudesIniciales, supervision, actividad, accesoRechazado, actualizarContador }: {
  solicitudesIniciales: boolean; supervision: boolean; actividad: () => void; accesoRechazado: () => void; actualizarContador: (n: number) => void;
}) {
  const [tab, setTab] = useState(solicitudesIniciales ? "solicitudes" : "avisos");
  const [filtro, setFiltro] = useState("todas");
  const [pagina, setPagina] = useState(1);
  const [revision, setRevision] = useState(0);
  const [datos, setDatos] = useState<Listado>();
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (tab !== "avisos") return;
    const c = new AbortController();
    setDatos(undefined);
    apiEditorial<Listado>("notificaciones?" + new URLSearchParams({ filtro, pagina: String(pagina), limite: "10" }), c.signal)
      .then(r => { if (!c.signal.aborted) { setDatos(r); actualizarContador(r.no_leidas); } })
      .catch(e => { if (!c.signal.aborted) { if (esErrorAcceso(e)) accesoRechazado(); else setError(mensajeError(e)); } });
    return () => c.abort();
  }, [tab, filtro, pagina, revision, accesoRechazado, actualizarContador]);
  async function marcar(id?: string) {
    setOcupado(true); setError("");
    try {
      const r = await apiEditorial<{ no_leidas: number }>("notificaciones/" + (id ? id + "/leida" : "marcar-todas"), new AbortController().signal, "POST");
      actualizarContador(r.no_leidas); setPagina(1); setRevision(v => v + 1); actividad();
    } catch (e) { if (esErrorAcceso(e)) accesoRechazado(); else setError(mensajeError(e)); }
    finally { setOcupado(false); }
  }
  return <section className="editorial centro-notificaciones">
    <h1>Notificaciones</h1>
    <p>Consulta tus avisos y gestiona las solicitudes editoriales.</p>
    <nav className="pestanas-notificaciones" aria-label="Contenido de notificaciones">
      <button className="boton-secundario" aria-pressed={tab === "avisos"} onClick={() => setTab("avisos")}>Avisos</button>
      <button className="boton-secundario" aria-pressed={tab === "solicitudes"} onClick={() => setTab("solicitudes")}>Solicitudes</button>
    </nav>
    {tab === "solicitudes" ? <SolicitudesEditoriales paginaCompleta soloSolicitudes supervision={supervision} actividad={actividad} accesoRechazado={accesoRechazado} /> : <>
      <div className="filtros-notificaciones">
        <label>Mostrar <select value={filtro} onChange={e => { setFiltro(e.target.value); setPagina(1); }}><option value="todas">Todas</option><option value="no_leidas">No leídas</option></select></label>
        <button className="boton-secundario" disabled={ocupado || !datos?.no_leidas} onClick={() => void marcar()}>Marcar todos como leídos</button>
      </div>
      {error && <p className="mensaje mensaje-denegada" role="alert">{error}</p>}
      {!datos ? !error && <p role="status">Cargando avisos…</p> : <>
        {datos.elementos.length === 0 && <p className="tarjeta-alta">No hay avisos para este filtro.</p>}
        <ul className="lista-notificaciones">{datos.elementos.map(a => <li key={a.id_notificacion} className={a.leida_en ? "" : "aviso-no-leido"}>
          <IconoPanel tipo={a.tipo === "destacado_programado_omitido" ? "publicidad" : a.tipo.startsWith("solicitud_editorial_") ? "revision" : "avisos"} />
          <div><strong>{titulos[a.tipo] ?? "Aviso del portal"}</strong><p>{a.mensaje}</p>
            <small>{new Date(a.creada_en).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "medium", timeStyle: "short" })} · {a.leida_en ? "Leído" : "Sin leer"}</small>
            {a.href && <p><a href={a.href}>Consultar noticia</a></p>}
          </div>
          {!a.leida_en && <button className="boton-secundario" disabled={ocupado} onClick={() => void marcar(a.id_notificacion)}>Marcar como leído</button>}
        </li>)}</ul>
        <nav className="paginas-usuarios" aria-label="Páginas de avisos">
          <button className="boton-secundario" disabled={pagina <= 1} onClick={() => setPagina(p => p - 1)}>Anterior</button>
          <span>Página {pagina} de {Math.max(1, datos.total_paginas)}</span>
          <button className="boton-secundario" disabled={pagina >= datos.total_paginas} onClick={() => setPagina(p => p + 1)}>Siguiente</button>
        </nav>
      </>}
    </>}
  </section>;
}
