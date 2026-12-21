import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { solicitarApi } from "../cliente-http";
import type { Anuncio, Espacio, Imagen } from "./modelos";
import "./publicidad.css";

const anchoEscritorio = "(min-width: 801px)";

function useEscritorio() {
  const [escritorio, setEscritorio] = useState(() => window.innerWidth >= 801);
  useEffect(() => {
    const media = window.matchMedia?.(anchoEscritorio);
    if (!media) return;
    const adaptar = () => setEscritorio(media.matches);
    adaptar();
    media.addEventListener("change", adaptar);
    return () => media.removeEventListener("change", adaptar);
  }, []);
  return escritorio;
}

function useAnuncios(ruta: string, habilitado: boolean, revision: number) {
  const [anuncios, setAnuncios] = useState<Anuncio[]>([]);
  const [resultado, setResultado] = useState<{ ruta: string; revision: number; correcto: boolean; falloRed: boolean }>();
  useEffect(() => {
    if (!habilitado) return;
    const control = new AbortController();
    let consulta: ReturnType<typeof setTimeout>;
    const vencimientos: ReturnType<typeof setTimeout>[] = [];
    async function leer() {
      const inicio = Date.now();
      try {
        const r = await solicitarApi("/api/publico/publicidad", {
          signal: control.signal,
          privada: false,
        });
        if (!r.ok) throw new Error();
        const datos = (await r.json()) as {
          anuncios?: Anuncio[];
          actualizar_en_ms?: number;
        };
        if (control.signal.aborted) return;
        vencimientos.splice(0).forEach(clearTimeout);
        const demora = Date.now() - inicio;
        const visibles = (datos.anuncios ?? []).filter(
          (a) => !a.propio || a.propio.vigencia_ms > demora,
        );
        setAnuncios(visibles);
        setResultado(actual => actual?.ruta === ruta && actual.revision === revision && actual.correcto ? actual : { ruta, revision, correcto: true, falloRed: false });
        for (const a of visibles) {
          if (a.propio)
            vencimientos.push(
              setTimeout(() => {
                setAnuncios((actual) => actual.filter((x) => x !== a));
              }, a.propio.vigencia_ms - demora),
            );
        }
        consulta = setTimeout(
          () => {
            void leer();
          },
          Math.max(250, (datos.actualizar_en_ms ?? 60_000) - demora),
        );
      } catch (error) {
        if (!control.signal.aborted) {
          setAnuncios([]);
          const falloRed = error instanceof TypeError;
          setResultado(actual => actual?.ruta === ruta && actual.revision === revision && !actual.correcto && actual.falloRed === falloRed ? actual : { ruta, revision, correcto: false, falloRed });
          consulta = setTimeout(() => {
            void leer();
          }, 60_000);
        }
      }
    }
    void leer();
    return () => {
      control.abort();
      clearTimeout(consulta);
      vencimientos.forEach(clearTimeout);
    };
  }, [ruta, habilitado, revision]);
  return { anuncios: habilitado ? anuncios : [], resultado };
}

export function ImagenBanner({ banner, ocultar, cargada }: { banner: Imagen; ocultar?: () => void; cargada?: () => void }) {
  const imagen = <img src={banner.imagen} alt={banner.texto_alternativo} onError={ocultar} onLoad={cargada} />;
  return banner.destino_url ? (
    <a
      href={banner.destino_url}
      rel="sponsored noopener noreferrer"
      target="_blank"
    >
      {imagen}
    </a>
  ) : (
    imagen
  );
}

type ResultadoSonda = "cargada" | "error" | "indeterminado";
type DiagnosticoRed = "comprobando" | "probable" | "indeterminado";
const sondaPublicitaria = "/diagnostico/publicidad/ads/banner.svg";
const sondaControl = "/diagnostico/control/muestra.svg";
const contenidoSonda = '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4" viewBox="0 0 4 4"><rect width="4" height="4" fill="#777"/></svg>';

function comprobarImagen(url: string, signal: AbortSignal): Promise<ResultadoSonda> {
  if (signal.aborted) return Promise.resolve("indeterminado");
  return new Promise(resolve => {
    const imagen = new Image();
    const terminar = (resultado: ResultadoSonda) => {
      clearTimeout(plazo);
      signal.removeEventListener("abort", cancelar);
      imagen.onload = null;
      imagen.onerror = null;
      imagen.removeAttribute("src");
      resolve(resultado);
    };
    const cancelar = () => terminar("indeterminado");
    const plazo = setTimeout(cancelar, 5000);
    signal.addEventListener("abort", cancelar, { once: true });
    imagen.onload = () => terminar(imagen.naturalWidth === 4 && imagen.naturalHeight === 4 ? "cargada" : "indeterminado");
    imagen.onerror = () => terminar("error");
    imagen.src = url;
  });
}

// Comprobamos el estado HTTP del recurso de diagnóstico, no el de la creatividad.
// Un 404, 5xx, redirección, contenido incorrecto o timeout no son señales de bloqueo.
async function comprobarRespuesta(url: string, signal: AbortSignal) {
  const alcance = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
  try {
    const respuesta = await fetch(url, { cache: "no-store", credentials: "omit", signal: alcance });
    if (!respuesta.ok || respuesta.redirected || !respuesta.headers.get("content-type")?.includes("image/svg+xml"))
      return "indeterminado";
    return (await respuesta.text()).trim() === contenidoSonda ? "cargada" : "indeterminado";
  } catch (error) {
    return !alcance.aborted && error instanceof TypeError ? "error" : "indeterminado";
  }
}

async function comprobarBloqueoRed(signal: AbortSignal): Promise<DiagnosticoRed> {
  let violacionCsp = false;
  const registrarCsp = (evento: SecurityPolicyViolationEvent) => {
    if (["img-src", "connect-src"].includes(evento.effectiveDirective))
      violacionCsp = true;
  };
  document.addEventListener("securitypolicyviolation", registrarCsp);
  try {
    // Las dos imágenes contienen exactamente los mismos bytes. No se muestran
    // ni se utilizan como vía alternativa para entregar publicidad.
    for (let intento = 0; intento < 2; intento++) {
      if (signal.aborted || violacionCsp || document.visibilityState !== "visible") return "indeterminado";
      const marca = `?comprobacion=${Date.now()}-${intento}`;
      const publicidad = sondaPublicitaria + marca;
      const control = sondaControl + marca;
      const [imagenPublicidad, imagenControl] = await Promise.all([
        comprobarImagen(publicidad, signal),
        comprobarImagen(control, signal),
      ]);
      if (imagenPublicidad !== "error" || imagenControl !== "cargada") return "indeterminado";
      const [respuestaPublicidad, respuestaControl] = await Promise.all([
        comprobarRespuesta(publicidad, signal),
        comprobarRespuesta(control, signal),
      ]);
      if (signal.aborted || violacionCsp || document.visibilityState !== "visible" ||
        respuestaControl !== "cargada" || respuestaPublicidad === "indeterminado")
        return "indeterminado";
    }
    return "probable";
  } finally {
    document.removeEventListener("securitypolicyviolation", registrarCsp);
  }
}

const cargadores = new Map<string, Promise<void>>();
function cargarAdsense(cliente: string) {
  const anterior = cargadores.get(cliente);
  if (anterior) return anterior;
  const nuevo = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src =
      "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" +
      cliente;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error("AdSense no disponible"));
    };
    document.head.append(script);
  });
  cargadores.set(cliente, nuevo);
  void nuevo.catch(() => cargadores.delete(cliente));
  return nuevo;
}

function Adsense({
  cliente,
  unidad,
  ubicacion,
  ocultar,
}: {
  cliente: string;
  unidad: string;
  ubicacion: Espacio;
  ocultar: () => void;
}) {
  const nodo = useRef<HTMLModElement>(null);
  useEffect(() => {
    const anuncio = nodo.current;
    if (
      !anuncio ||
      !/^ca-pub-[0-9]{16}$/.test(cliente) ||
      !/^[0-9]{1,20}$/.test(unidad)
    )
      return;
    let activo = true;
    const plazo = setTimeout(ocultar, 15_000);
    const revisar = new MutationObserver(() => {
      const estado = anuncio.dataset.adStatus;
      if (estado === "unfilled") ocultar();
      if (estado === "filled") clearTimeout(plazo);
    });
    revisar.observe(anuncio, {
      attributes: true,
      attributeFilter: ["data-ad-status"],
    });
    void cargarAdsense(cliente)
      .then(() => {
        if (!activo || !anuncio.isConnected || anuncio.dataset.adIniciado)
          return;
        const contexto = window as Window & { adsbygoogle?: object[] };
        anuncio.dataset.adIniciado = "true";
        (contexto.adsbygoogle ??= []).push({});
      })
      .catch(() => {
        if (activo) ocultar();
      });
    return () => {
      activo = false;
      clearTimeout(plazo);
      revisar.disconnect();
    };
  }, [cliente, unidad, ocultar]);
  return (
    <ins
      ref={nodo}
      className="adsbygoogle"
      style={{ display: "block" }}
      data-ad-client={cliente}
      data-ad-slot={unidad}
      data-ad-format={ubicacion === "lateral" ? "vertical" : "horizontal"}
      data-full-width-responsive="false"
    />
  );
}

function EspacioAnuncio({ anuncio, comprobar, resultado, falloImagen }: {
  anuncio: Anuncio; comprobar: boolean;
  resultado: (clave: string, oculto: boolean) => void;
  falloImagen: (clave: string, fallo: boolean) => void;
}) {
  const [sinAnuncio, setSinAnuncio] = useState(false);
  const [cargada, setCargada] = useState(false);
  const nodo = useRef<HTMLElement>(null);
  // El setter es estable y evita ejecutar el tag de nuevo en cada render.
  const ocultar = useRef(() => setSinAnuncio(true)).current;
  useEffect(() => {
    if (!comprobar || !cargada || !anuncio.propio || sinAnuncio) return;
    let consecutivas = 0;
    function evaluar() {
      const e = nodo.current;
      const imagen = e?.querySelector("img");
      const control = document.querySelector("#contenido-publico");
      if (!e || !imagen?.naturalWidth || !control?.getBoundingClientRect().width ||
        document.visibilityState !== "visible") { consecutivas = 0; return; }
      const oculto = [e, imagen].some(n => {
        const estilo = getComputedStyle(n);
        return estilo.display === "none" || estilo.visibility === "hidden" || estilo.opacity === "0" ||
          n.getBoundingClientRect().width === 0 || n.getBoundingClientRect().height === 0;
      });
      consecutivas = oculto ? consecutivas + 1 : 0;
      if (!oculto || consecutivas === 2) resultado(anuncio.propio!.imagen, oculto);
    }
    const reloj = setInterval(evaluar, 600);
    return () => clearInterval(reloj);
  }, [comprobar, cargada, anuncio.propio?.imagen, sinAnuncio, resultado]);
  if (sinAnuncio || (!anuncio.propio && !anuncio.adsense)) return null;
  return (
    <aside
      aria-label={`Publicidad ${anuncio.ubicacion}`}
      className={`espacio-publicitario espacio-${anuncio.ubicacion}`}
      ref={nodo}
    >
      <span>Publicidad</span>
      {anuncio.propio ? (
        <ImagenBanner
          banner={anuncio.propio}
          ocultar={() => {
            falloImagen(anuncio.propio!.imagen, true);
            ocultar();
          }}
          cargada={() => {
            falloImagen(anuncio.propio!.imagen, false);
            setCargada(true);
          }}
        />
      ) : (
        anuncio.adsense && (
          <Adsense
            {...anuncio.adsense}
            ubicacion={anuncio.ubicacion}
            ocultar={ocultar}
          />
        )
      )}
    </aside>
  );
}

const claveAvisoSesion = "superinka.aviso-publicidad.presentado";
let avisoPresentado = false;

function registrarAvisoSesion() {
  if (avisoPresentado) return false;
  try {
    if (sessionStorage.getItem(claveAvisoSesion) === "1") return false;
    sessionStorage.setItem(claveAvisoSesion, "1");
  } catch {
    // Conserva la limitación durante la navegación aunque el almacenamiento esté restringido.
  }
  avisoPresentado = true;
  return true;
}

function ModalPublicidad({ reintentar, continuar }: { reintentar: () => void; continuar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  const descripcion = useId();
  useEffect(() => {
    const nodo = dialogo.current;
    const anterior = document.activeElement;
    nodo?.showModal();
    return () => {
      nodo?.close();
      if (anterior instanceof HTMLElement && anterior.isConnected) anterior.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={dialogo} className="aviso-publicidad-modal" aria-labelledby={titulo} aria-describedby={descripcion}
      onCancel={e => { e.preventDefault(); continuar(); }}>
      <div className="aviso-publicidad-marca" aria-hidden="true">PN</div>
      <h2 id={titulo}>Permite la publicidad en nuestro portal</h2>
      <p id={descripcion}>La publicidad contribuye a sostener el trabajo editorial de SUPERINKA y mantener nuestras noticias accesibles.</p>
      <ol>
        <li>Abre el menú del bloqueador en tu navegador.</li>
        <li>Permite la publicidad únicamente en este sitio.</li>
        <li>Pulsa «Ya permití la publicidad» para comprobarlo.</li>
      </ol>
      <div className="aviso-publicidad-acciones">
        <button type="button" className="boton-principal" onClick={reintentar}>Ya permití la publicidad</button>
        <button type="button" className="boton-secundario" autoFocus onClick={continuar}>Continuar sin publicidad</button>
      </div>
    </dialog>
  );
}

export function PublicidadPublica({
  ruta,
  habilitado,
  sugerir = false,
  children,
}: {
  ruta: string;
  habilitado: boolean;
  sugerir?: boolean;
  children: ReactNode;
}) {
  const [revision, setRevision] = useState(0);
  const [descartado, setDescartado] = useState(false);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [ocultos, setOcultos] = useState<Record<string, boolean>>({});
  const [fallosImagen, setFallosImagen] = useState<Record<string, boolean>>({});
  const [diagnostico, setDiagnostico] = useState<{ contexto: string; estado: DiagnosticoRed }>();
  const [reintento, setReintento] = useState("");
  const { anuncios, resultado } = useAnuncios(ruta, habilitado, revision);
  const escritorio = useEscritorio();
  const contexto = JSON.stringify([ruta, revision]);
  const reportar = useCallback((clave: string, oculto: boolean) => {
    const id = contexto + clave;
    setOcultos(actual => actual[id] === oculto ? actual : { ...actual, [id]: oculto });
  }, [contexto]);
  const reportarFallo = useCallback((clave: string, fallo: boolean) => {
    const id = contexto + clave;
    setFallosImagen(actual => actual[id] === fallo ? actual : { ...actual, [id]: fallo });
  }, [contexto]);
  const visibles = anuncios.filter(a => escritorio || a.ubicacion !== "lateral");
  const catalogoActual = resultado?.ruta === ruta && resultado?.revision === revision;
  const falloRedCatalogo = catalogoActual && resultado?.falloRed;
  const sospechaRed = sugerir && habilitado && !descartado && !!(
    falloRedCatalogo || (catalogoActual && resultado?.correcto &&
      visibles.some(a => a.propio && fallosImagen[contexto + a.propio.imagen]))
  );
  const estadoRed = sospechaRed
    ? diagnostico?.contexto === contexto ? diagnostico.estado : "comprobando"
    : "indeterminado";
  useEffect(() => {
    if (!sospechaRed) {
      setDiagnostico(undefined);
      return;
    }
    const control = new AbortController();
    setDiagnostico({ contexto, estado: "comprobando" });
    void comprobarBloqueoRed(control.signal).then(estado => {
      if (!control.signal.aborted) setDiagnostico({ contexto, estado });
    }).catch(() => {
      if (!control.signal.aborted) setDiagnostico({ contexto, estado: "indeterminado" });
    });
    return () => control.abort();
  }, [sospechaRed, contexto]);
  const aviso = sugerir && habilitado && !descartado && (
    visibles.some(a => a.propio && ocultos[contexto + a.propio.imagen]) ||
    estadoRed === "probable"
  );
  useEffect(() => {
    if (!aviso) {
      setModalAbierto(false);
      return;
    }
    if (registrarAvisoSesion()) setModalAbierto(true);
  }, [aviso]);
  const avisoActual = useRef(aviso);
  avisoActual.current = aviso;
  useEffect(() => {
    if (!revision || !resultado || resultado.ruta !== ruta || resultado.revision !== revision || estadoRed === "comprobando") return;
    const timer = setTimeout(() => setReintento(avisoActual.current ? "La publicidad sigue oculta." : !resultado.correcto ? "No se pudo actualizar la publicidad." : sospechaRed ? "No se pudo determinar la causa de la carga fallida." : "Catálogo actualizado."), 2500);
    return () => clearTimeout(timer);
  }, [revision, ruta, resultado, estadoRed, sospechaRed]);
  function renderizar(lugar: Espacio) {
    const anuncio = anuncios.find((a) => a.ubicacion === lugar);
    return anuncio ? (
      <EspacioAnuncio
        key={
          ruta +
          revision +
          (anuncio.propio?.imagen ??
            anuncio.adsense?.cliente + "/" + anuncio.adsense?.unidad)
        }
        anuncio={anuncio}
        comprobar={sugerir}
        resultado={reportar}
        falloImagen={reportarFallo}
      />
    ) : null;
  }
  return (
    <>
      {aviso && modalAbierto && <ModalPublicidad
        reintentar={() => { setModalAbierto(false); setOcultos({}); setFallosImagen({}); setDiagnostico(undefined); setReintento(""); setRevision(n => n + 1); }}
        continuar={() => { setModalAbierto(false); setDescartado(true); }}
      />}
      {reintento && <p role="status">{reintento}</p>}
      {renderizar("superior")}
      <div className="contenido-con-publicidad">
        <div>{children}</div>
        {escritorio && renderizar("lateral")}
      </div>
      {renderizar("inferior")}
    </>
  );
}
