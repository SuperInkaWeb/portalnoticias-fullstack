import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  apiEditorial,
  esErrorAcceso,
  mensajeError,
} from "../editorial/api-editorial";
import {
  fechaLima,
  fechaUTC,
  mostrarFechaEditorial,
} from "../editorial/propuesta";
import type { ContextoEditorial } from "../editorial/modelos";
import { solicitarApi } from "../cliente-http";
import {
  lugares,
  medidas,
  type Banner,
  type Espacio,
  type Modo,
  type EscrituraModo,
} from "./modelos";
import "./publicidad.css";

const ruta = "administracion/publicidad";
type Datos = { banners: Banner[]; espacios: Modo[] };
type Edicion = { banner: Banner | null };
const nombreEspacio = {
  superior: "Superior",
  lateral: "Lateral",
  inferior: "Inferior",
};

export function PublicidadAdmin({
  actividad,
  accesoRechazado,
}: ContextoEditorial) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [actualizar, setActualizar] = useState(0);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [eliminar, setEliminar] = useState<Banner | null>(null);
  const [seleccion, setSeleccion] = useState<Banner | null>(null);
  const [error, setError] = useState("");
  const [estado, setEstado] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    const c = new AbortController();
    void apiEditorial<Datos>(ruta, c.signal)
      .then((d) => {
        if (c.signal.aborted) return;
        setDatos(d);
        actividad();
      })
      .catch((e) => {
        if (c.signal.aborted) return;
        if (esErrorAcceso(e)) accesoRechazado();
        else setError(mensajeError(e));
      });
    return () => c.abort();
  }, [actualizar, actividad, accesoRechazado]);

  async function escribir(
    subruta: string,
    metodo: string,
    cuerpo: unknown,
    mensaje: string,
  ) {
    await apiEditorial(
      ruta + subruta,
      new AbortController().signal,
      metodo,
      cuerpo,
    );
    setActualizar((n) => n + 1);
    setEstado(mensaje);
    actividad();
  }
  function mensajeFallo(e: unknown) {
    if (esErrorAcceso(e)) accesoRechazado();
    return mensajeError(e);
  }
  async function cambiar(b: Banner) {
    setOcupado(true);
    setError("");
    try {
      await escribir(
        `/banners/${b.id}/estado`,
        "PATCH",
        { activo: !b.activo },
        b.activo ? "Anuncio desactivado." : "Anuncio activado.",
      );
    } catch (e) {
      setError(mensajeFallo(e));
    } finally {
      setOcupado(false);
    }
  }
  const ahora = Date.now();

  return (
    <section className="editorial publicidad-admin">
      <div className="titulo-editorial">
        <div>
          <h1>Publicidad</h1>
          <p>Espacios y campañas del portal público · Hora de Perú</p>
        </div>
        <button
          type="button"
          className="boton-principal"
          onClick={() => setEdicion({ banner: null })}
        >
          Crear anuncio
        </button>
      </div>
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            type="button"
            onClick={() => {
              setError("");
              setActualizar((n) => n + 1);
            }}
          >
            Volver a intentar
          </button>
        </p>
      )}
      {estado && <p role="status">{estado}</p>}
      {!datos && !error && <p role="status">Cargando publicidad…</p>}
      {datos && (
        <>
          <section className="bloque-editorial">
            <h2>Modalidad por espacio</h2>
            <p>
              En modo AdSense se muestra primero la campaña propia vigente. El
              espacio lateral solo aparece en escritorio.
            </p>
            <div className="publicidad-config">
              {datos.espacios.map((e) => (
                <ConfigurarEspacio
                  key={
                    e.ubicacion +
                    e.modalidad +
                    e.adsense_cliente +
                    e.adsense_unidad
                  }
                  espacio={e}
                  guardar={(modo) =>
                    escribir(
                      "/espacios/" + e.ubicacion,
                      "PUT",
                      modo,
                      "Modalidad guardada.",
                    )
                  }
                  mensajeFallo={mensajeFallo}
                />
              ))}
            </div>
          </section>
          <section className="bloque-editorial">
            <h2>Anuncios</h2>
            {datos.banners.length === 0 ? (
              <p>Todavía no hay anuncios.</p>
            ) : (
              <div className="tabla-temas-contenedor">
                <table className="tabla-temas">
                  <thead>
                    <tr>
                      <th>Anuncio</th>
                      <th>Espacio</th>
                      <th>Vigencia en Perú</th>
                      <th>Estado</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {datos.banners.map((b) => (
                      <tr key={b.id}>
                        <td>
                          {b.imagen && (
                            <img
                              className="banner-en-lista"
                              loading="lazy"
                              alt={b.texto_alternativo}
                              src={b.imagen}
                            />
                          )}
                          <div>{b.nombre_banner}</div>
                        </td>
                        <td data-label="Espacio">
                          {nombreEspacio[b.ubicacion] ?? b.ubicacion}
                        </td>
                        <td data-label="Vigencia en Perú">
                          {mostrarFechaEditorial(b.inicio_en)}
                          <br />
                          {mostrarFechaEditorial(b.fin_en)}
                        </td>
                        <td data-label="Estado">
                          <span className="estado-usuario">
                          {!b.activo
                            ? "Desactivado"
                            : Date.parse(b.fin_en) <= ahora
                              ? "Vencido"
                              : Date.parse(b.inicio_en) > ahora
                                ? "Programado"
                                : "Vigente"}
                          </span>
                        </td>
                        <td data-label="Acciones">
                          <div className="acciones-editoriales">
                            <button
                              type="button"
                              className="boton-secundario"
                              onClick={() => setSeleccion(b)}
                            >
                              Vista previa
                            </button>
                            <button
                              type="button"
                              className="boton-secundario"
                              onClick={() => setEdicion({ banner: b })}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="boton-secundario"
                              disabled={ocupado}
                              onClick={() => void cambiar(b)}
                            >
                              {b.activo ? "Desactivar" : "Activar"}
                            </button>
                            <button
                              type="button"
                              className="boton-secundario"
                              onClick={() => setEliminar(b)}
                            >
                              Eliminar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="bloque-editorial">
            <h2>Vista previa de los espacios</h2>
            <VistaEspacios espacios={datos.espacios} banners={datos.banners} />
          </section>
        </>
      )}
      {seleccion && (
        <Dialogo
          titulo={seleccion.nombre_banner}
          cerrar={() => setSeleccion(null)}
          ocupado={false}
        >
          <VistaEspacios
            ubicacion={seleccion.ubicacion}
            imagen={seleccion.imagen}
            alt={seleccion.texto_alternativo}
          />
          <p>
            Vigencia en Perú · {mostrarFechaEditorial(seleccion.inicio_en)} a{" "}
            {mostrarFechaEditorial(seleccion.fin_en)}
          </p>
        </Dialogo>
      )}
      {edicion && (
        <EditarBanner
          banner={edicion.banner}
          cerrar={() => setEdicion(null)}
          guardar={async (cuerpo) => {
            const b = edicion.banner;
            await escribir(
              b ? "/banners/" + b.id : "/banners",
              b ? "PATCH" : "POST",
              cuerpo,
              b ? "Anuncio actualizado." : "Anuncio creado.",
            );
            setEdicion(null);
          }}
          mensajeFallo={mensajeFallo}
        />
      )}
      {eliminar && (
        <EliminarBanner
          banner={eliminar}
          cerrar={() => setEliminar(null)}
          confirmar={async (nombre_banner) => {
            await escribir(
              "/banners/" + eliminar.id,
              "DELETE",
              { nombre_banner },
              "Anuncio eliminado.",
            );
            setEliminar(null);
          }}
          mensajeFallo={mensajeFallo}
        />
      )}
    </section>
  );
}

function ConfigurarEspacio({
  espacio,
  guardar,
  mensajeFallo,
}: {
  espacio: Modo;
  guardar: (modo: EscrituraModo) => Promise<void>;
  mensajeFallo: (e: unknown) => string;
}) {
  const [modo, setModo] = useState(espacio);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setError("");
    try {
      await guardar(modo.modalidad === "adsense" ? {
        modalidad: "adsense",
        adsense_cliente: modo.adsense_cliente ?? "",
        adsense_unidad: modo.adsense_unidad ?? "",
      } : { modalidad: modo.modalidad });
    } catch (e) {
      setError(mensajeFallo(e));
    } finally {
      setOcupado(false);
    }
  }
  const nombre = nombreEspacio[espacio.ubicacion];
  return (
    <form
      aria-label={`Configurar espacio ${nombre}`}
      onSubmit={(e) => void enviar(e)}
    >
      <h3>{nombre}</h3>
      <small>
        {medidas[espacio.ubicacion]} px
        {espacio.ubicacion === "lateral" ? " · Escritorio" : ""}
      </small>
      <label className="campo-editorial">
        Modalidad de {nombre}
        <select
          value={modo.modalidad}
          disabled={ocupado}
          onChange={(e) =>
            setModo({ ...modo, modalidad: e.target.value as Modo["modalidad"] })
          }
        >
          <option value="propia">Publicidad propia</option>
          <option value="adsense">AdSense como respaldo</option>
          <option value="desactivada">Desactivada</option>
        </select>
      </label>
      {modo.modalidad === "adsense" && (
        <>
          <label className="campo-editorial">
            ID público de editor{" "}
            <input
              required
              pattern="ca-pub-[0-9]{16}"
              value={modo.adsense_cliente ?? ""}
              onChange={(e) =>
                setModo({ ...modo, adsense_cliente: e.target.value.trim() })
              }
              placeholder="ca-pub-…"
            />
          </label>
          <label className="campo-editorial">
            ID público de unidad{" "}
            <input
              required
              inputMode="numeric"
              pattern="[0-9]{1,20}"
              value={modo.adsense_unidad ?? ""}
              onChange={(e) =>
                setModo({ ...modo, adsense_unidad: e.target.value.trim() })
              }
            />
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="boton-principal boton-editorial" disabled={ocupado}>
        Guardar modalidad
      </button>
    </form>
  );
}

function Dialogo({
  titulo,
  cerrar,
  ocupado,
  children,
}: {
  titulo: string;
  cerrar: () => void;
  ocupado: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    const previo = document.activeElement;
    d?.showModal();
    return () => {
      d?.close();
      if (previo instanceof HTMLElement && previo.isConnected) previo.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialogo-catalogo dialogo-publicidad"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!ocupado) cerrar();
      }}
    >
      <div className="cabecera-bloque">
        <h2 id={id}>{titulo}</h2>
        <button
          type="button"
          className="boton-secundario"
          aria-label="Cerrar"
          disabled={ocupado}
          onClick={cerrar}
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}

function EditarBanner({
  banner,
  cerrar,
  guardar,
  mensajeFallo,
}: {
  banner: Banner | null;
  cerrar: () => void;
  guardar: (datos: FormData) => Promise<void>;
  mensajeFallo: (e: unknown) => string;
}) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [temporal, setTemporal] = useState<string | null>(null);
  const [espacio, setEspacio] = useState<Espacio>(
    banner && lugares.includes(banner.ubicacion)
      ? banner.ubicacion
      : "superior",
  );
  const [alt, setAlt] = useState(banner?.texto_alternativo ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!archivo) {
      setTemporal(null);
      return;
    }
    const url = URL.createObjectURL(archivo);
    setTemporal(url);
    return () => URL.revokeObjectURL(url);
  }, [archivo]);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setError("");
    try {
      const form = new FormData(e.currentTarget);
      const inicio = String(form.get("inicio_en") ?? ""),
        fin = String(form.get("fin_en") ?? "");
      const utcInicio =
        banner && fechaLima(banner.inicio_en) === inicio
          ? banner.inicio_en
          : fechaUTC(inicio);
      const utcFin =
        banner && fechaLima(banner.fin_en) === fin
          ? banner.fin_en
          : fechaUTC(fin);
      if (!utcInicio || !utcFin || Date.parse(utcInicio) >= Date.parse(utcFin))
        throw new Error("El fin debe ser posterior al inicio.");
      form.set("inicio_en", utcInicio);
      form.set("fin_en", utcFin);
      form.set("activo", String(form.get("activo") === "on"));
      if (banner) form.set("actualizado_en", banner.actualizado_en);
      if (archivo) form.set("archivo", archivo);
      else form.delete("archivo");
      await guardar(form);
    } catch (e) {
      setError(
        e instanceof Error &&
          e.message === "El fin debe ser posterior al inicio."
          ? e.message
          : mensajeFallo(e),
      );
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialogo
      titulo={banner ? "Editar anuncio" : "Crear anuncio"}
      cerrar={cerrar}
      ocupado={ocupado}
    >
      <form className="formulario-campana" onSubmit={(e) => void enviar(e)}>
        <label className="campo-editorial">
          Nombre del anuncio
          <input
            name="nombre_banner"
            defaultValue={banner?.nombre_banner}
            required
            maxLength={140}
          />
        </label>
        <label className="campo-editorial">
          Espacio
          <select
            name="ubicacion"
            value={espacio}
            onChange={(e) => setEspacio(e.target.value as Espacio)}
          >
            {lugares.map((lugar) => (
              <option key={lugar} value={lugar}>
                {nombreEspacio[lugar]}
              </option>
            ))}
          </select>
        </label>
        <label className="campo-editorial ancho-completo">
          Imagen
          <input
            name="archivo"
            type="file"
            required={!banner}
            accept=".jpg,.jpeg,.png,.webp"
            onChange={(e) => {
              setError("");
              const f = e.target.files?.[0];
              const ext = f?.name
                .match(/\.(jpe?g|png|webp)$/i)?.[1]
                .toLowerCase();
              if (
                f &&
                (!ext ||
                  f.type !== "image/" + (ext === "jpg" ? "jpeg" : ext) ||
                  !f.size ||
                  f.size > 2_000_000)
              ) {
                setError(
                  "Selecciona un JPG, JPEG, PNG o WebP válido de hasta 2 MB.",
                );
                e.target.value = "";
                setArchivo(null);
                return;
              }
              setArchivo(f ?? null);
            }}
          />
        </label>
        <small className="ancho-completo">JPG, JPEG, PNG o WebP · Recomendado {medidas[espacio]} px · Máximo 2 MB.</small>
        <label className="campo-editorial ancho-completo">
          Texto alternativo
          <input
            name="texto_alternativo"
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
            required
            maxLength={500}
          />
        </label>
        <label className="campo-editorial ancho-completo">
          Enlace HTTPS (opcional)
          <input
            name="destino_url"
            type="url"
            defaultValue={banner?.destino_url ?? ""}
            maxLength={2048}
          />
        </label>
        <label className="campo-editorial">
          Inicio (hora de Perú)
          <input
            type="datetime-local"
            name="inicio_en"
            defaultValue={fechaLima(banner?.inicio_en)}
            required
          />
        </label>
        <label className="campo-editorial">
          Fin (hora de Perú)
          <input
            type="datetime-local"
            name="fin_en"
            defaultValue={fechaLima(banner?.fin_en)}
            required
          />
        </label>
        <label className="ancho-completo">
          <input
            type="checkbox"
            name="activo"
            defaultChecked={banner?.activo ?? false}
          />{" "}
          Campaña activa
        </label>
        <div className="ancho-completo"><VistaEspacios
          ubicacion={espacio}
          imagen={temporal ?? banner?.imagen}
          alt={alt}
        /></div>
        {error && <p className="mensaje mensaje-denegada ancho-completo" role="alert">{error}</p>}
        <div className="acciones-editoriales ancho-completo">
          <button className="boton-secundario" type="button" disabled={ocupado} onClick={cerrar}>
            Cancelar
          </button>
          <button className="boton-principal boton-editorial" disabled={ocupado}>
            {ocupado ? "Guardando…" : "Guardar anuncio"}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

function EliminarBanner({
  banner,
  cerrar,
  confirmar,
  mensajeFallo,
}: {
  banner: Banner;
  cerrar: () => void;
  confirmar: (nombre: string) => Promise<void>;
  mensajeFallo: (e: unknown) => string;
}) {
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado || texto !== banner.nombre_banner) return;
    setOcupado(true);
    try {
      await confirmar(texto);
    } catch (e) {
      setError(mensajeFallo(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Dialogo titulo="Eliminar anuncio" cerrar={cerrar} ocupado={ocupado}>
      <form onSubmit={(e) => void enviar(e)}>
        <p>
          El anuncio dejará de estar disponible. Escribe{" "}
          <strong>{banner.nombre_banner}</strong> para confirmar.
        </p>
        <label className="campo-editorial">
          Nombre exacto
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="acciones-editoriales">
          <button autoFocus className="boton-secundario" type="button" disabled={ocupado} onClick={cerrar}>
            Cancelar
          </button>
          <button
            className="boton-principal boton-peligro boton-editorial"
            disabled={ocupado || texto !== banner.nombre_banner}
          >
            Eliminar anuncio
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

function VistaEspacios({
  ubicacion,
  imagen,
  alt,
  espacios,
  banners,
}: {
  ubicacion?: Espacio;
  imagen?: string | null;
  alt?: string;
  espacios?: Modo[];
  banners?: Banner[];
}) {
  const [movil, setMovil] = useState(false);
  const [ahora, setAhora] = useState(Date.now);
  useEffect(() => {
    if (banners) setAhora(Date.now());
  }, [banners]);
  useEffect(() => {
    if (!banners) return;
    const instante = Date.now();
    const proximos = banners.flatMap(b => [Date.parse(b.inicio_en), Date.parse(b.fin_en)])
      .filter(fecha => fecha > instante);
    const timer = setTimeout(() => setAhora(Date.now()),
      Math.min(60_000, ...proximos.map(fecha => fecha - instante)));
    return () => clearTimeout(timer);
  }, [ahora, banners]);
  function espacio(l: Espacio) {
    const configuracion = espacios?.find((e) => e.ubicacion === l);
    const vigente = configuracion && configuracion.modalidad !== "desactivada"
      ? banners?.find(b => b.ubicacion === l && b.activo &&
        Date.parse(b.inicio_en) <= ahora && ahora < Date.parse(b.fin_en))
      : undefined;
    const fuente = ubicacion === l ? imagen : vigente?.imagen;
    return (
      <div className={`vista-espacio ${l}`}>
        <span>
          {nombreEspacio[l]} · {medidas[l]} px
        </span>
        {fuente ? (
          <ImagenVista key={fuente} src={fuente} alt={(ubicacion === l ? alt : vigente?.texto_alternativo) || "Vista previa de la imagen"} />
        ) : vigente ? (
          <p>Imagen no disponible</p>
        ) : configuracion?.modalidad === "desactivada" ? (
          <p>Desactivado</p>
        ) : configuracion?.modalidad === "adsense" ? (
          <p>AdSense como respaldo</p>
        ) : <p>{ubicacion === l ? "Selecciona una imagen" : "Sin campaña vigente"}</p>}
      </div>
    );
  }
  return (
    <div>
      {espacios && <p>Simulación según la vigencia actual. La portada utiliza la hora del servidor.</p>}
      <div
        className="acciones-editoriales"
        role="group"
        aria-label="Dispositivo de la vista previa"
      >
        <button
          type="button"
          className="boton-secundario"
          aria-pressed={!movil}
          onClick={() => setMovil(false)}
        >
          Escritorio
        </button>
        <button
          type="button"
          className="boton-secundario"
          aria-pressed={movil}
          onClick={() => setMovil(true)}
        >
          Móvil
        </button>
      </div>
      <div className={`vista-espacios ${movil ? "movil" : "escritorio"}`}>
        {espacio("superior")}
        <div className={movil ? "" : "vista-cuerpo"}>
          <p>Contenido del portal</p>
          {!movil && espacio("lateral")}
        </div>
        {espacio("inferior")}
      </div>
    </div>
  );
}

function ImagenVista({ src, alt }: { src: string; alt: string }) {
  const [imagen, setImagen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    setError("");
    setImagen(null);
    if (src.startsWith("blob:")) {
      setImagen(src);
      return;
    }
    if (!src.startsWith("/api/administracion/publicidad/imagenes/")) {
      setError("La imagen administrativa no está disponible.");
      return;
    }
    const controlador = new AbortController();
    let temporal: string | undefined;
    void solicitarApi(src, { signal: controlador.signal, privada: true, timeoutMs: 30_000 })
      .then(async respuesta => {
        if (!respuesta.ok) throw new Error(respuesta.status === 401 || respuesta.status === 403
          ? "Comprueba tu sesión para ver la imagen."
          : "No se pudo obtener la imagen (" + respuesta.status + ").");
        const archivo = await respuesta.blob();
        if (!archivo.size || !/^image\/(jpeg|png|webp)$/.test(archivo.type))
          throw new Error("La respuesta no contiene una imagen válida.");
        if (controlador.signal.aborted) return;
        temporal = URL.createObjectURL(archivo);
        setImagen(temporal);
      })
      .catch(e => {
        if (!controlador.signal.aborted) setError(e instanceof Error && !(e instanceof TypeError) && e.name === "Error" ? e.message : "No se pudo consultar la imagen. Comprueba la conexión y el navegador.");
      });
    return () => {
      controlador.abort();
      if (temporal) URL.revokeObjectURL(temporal);
    };
  }, [src, revision]);
  if (error) return <div className="vista-imagen-error">
    <p>{error}</p>
    <button type="button" className="boton-secundario" onClick={() => setRevision(n => n + 1)}>Reintentar imagen</button>
  </div>;
  if (!imagen) return <p role="status">Cargando imagen…</p>;
  return <img src={imagen} alt={alt} onError={() => setError("No se pudo visualizar la imagen.")} />;
}
