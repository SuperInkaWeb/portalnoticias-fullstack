import { PublicidadAdmin } from "./publicidad/PublicidadAdmin";
import { ConfiguracionAdmin } from "./configuracion/ConfiguracionAdmin";
import { MiPerfil } from "./usuarios/MiPerfil";
import { AlmacenamientoAdmin } from "./editorial/Almacenamiento";
import { CentroNotificaciones } from "./editorial/CentroNotificaciones";
import { apiEditorial } from "./editorial/api-editorial";
import { Ayuda } from "./editorial/Ayuda";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { MouseEvent } from "react";
import { comprobarRutaPanel } from "./rutas-panel";
import { consultarSesion } from "./sesion";
import type { Cuenta, ResultadoSesion } from "./sesion";
import { Usuarios } from "./usuarios/Usuarios";
import { Catalogos } from "./catalogos/Catalogos";
import { MisTemas } from "./temas/MisTemas";
import { NuevaNoticia } from "./editorial/NuevaNoticia";
import { FormularioNoticia } from "./editorial/FormularioNoticia";
import { BibliotecaImagenes } from "./editorial/BibliotecaImagenes";
import { VistaPrevia } from "./editorial/VistaPrevia";
import { BandejaRevision } from "./supervision/BandejaRevision";
import { HistorialNoticia } from "./editorial/HistorialNoticia";
import { RevisionNoticia } from "./supervision/RevisionNoticia";
import { IconoPanel, Dashboard } from "./PanelInicio";

type Estado = ResultadoSesion | { tipo: "cargando" | "error" | "vencida" };
const perfiles = {
  editor: {
    nombre: "Editor",
    descripcion:
      "Tu perfil está orientado a la preparación y gestión de noticias propias.",
  },
  supervisor: {
    nombre: "Supervisor",
    descripcion:
      "Tu perfil está orientado a la revisión y las decisiones editoriales.",
  },
  superadmin: {
    nombre: "Superadministrador",
    descripcion:
      "Tu perfil está orientado a la administración del portal y sus accesos.",
  },
};

function estadoInicial(): Estado {
  const motivo = new URLSearchParams(window.location.search).get("acceso");
  if (motivo === "denegado") return { tipo: "denegada" };
  if (motivo === "error") return { tipo: "error" };
  return { tipo: "cargando" };
}

function Marca() {
  return (
    <a className="marca" href="/" aria-label="Portal de Noticias, inicio">
      <span className="marca-icono" aria-hidden="true">
        PN
        <span />
      </span>
      <span>
        Portal de Noticias
        <span className="marca-descriptor">Equipo editorial</span>
      </span>
    </a>
  );
}

function irAlContenido(evento: MouseEvent<HTMLAnchorElement>) {
  evento.preventDefault();
  document.getElementById("contenido")?.focus();
}

function Bienvenida({
  cuenta,
  verificando,
  aviso,
  comprobar,
  actividad,
}: {
  cuenta: Cuenta;
  verificando: boolean;
  aviso: boolean;
  comprobar: () => void;
  actividad: () => void;
}) {
  const perfil = perfiles[cuenta.rol];
  const [vista, setVista] = useState(window.location.hash);
  const [noLeidas, setNoLeidas] = useState(0);
  const notificaciones = vista === "#notificaciones" || vista === "#solicitudes";
  useEffect(() => {
    if (["denegada", "inexistente"].includes(comprobarRutaPanel(vista, cuenta.rol))) return;
    const c = new AbortController();
    let consultando = false;
    const consultar = async () => {
      if (document.visibilityState === "hidden" || consultando) return;
      consultando = true;
      try {
        const r = await apiEditorial<{ no_leidas: number }>("notificaciones/contador", c.signal);
        if (!c.signal.aborted && Number.isInteger(r?.no_leidas)) setNoLeidas(r.no_leidas);
      } catch {
        // El sondeo no altera el estado de autenticación ni la inactividad.
      } finally {
        consultando = false;
      }
    };
    void consultar();
    const intervalo = window.setInterval(consultar, 60000);
    document.addEventListener("visibilitychange", consultar);
    return () => {
      c.abort();
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", consultar);
    };
  }, [vista, cuenta.rol]);
  const [menuAbierto, setMenuAbierto] = useState(() => window.innerWidth > 800);
  const botonMenu = useRef<HTMLButtonElement>(null);
  const botonLateral = useRef<HTMLButtonElement>(null);
  const [movil, setMovil] = useState(() => window.innerWidth <= 800);
  useEffect(() => {
    const adaptar = () => {
      const pequeno = window.innerWidth <= 800;
      setMovil(pequeno);
      setMenuAbierto(!pequeno);
    };
    window.addEventListener("resize", adaptar);
    return () => window.removeEventListener("resize", adaptar);
  }, []);
  const menu = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (movil && menuAbierto)
      menu.current
        ?.querySelector<HTMLButtonElement>(".cerrar-menu-movil")
        ?.focus();
  }, [movil, menuAbierto]);
  useEffect(() => {
    if (!menuAbierto || window.innerWidth > 800) return;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
    };
  }, [menuAbierto]);
  useEffect(() => {
    function teclado(e: KeyboardEvent) {
      if (!menuAbierto || window.innerWidth > 800) return;
      if (e.key === "Escape") {
        e.preventDefault();
        setMenuAbierto(false);
        botonMenu.current?.focus();
      }
      if (e.key === "Tab") {
        const enlaces = [
          ...Array.from(
            menu.current?.querySelectorAll<HTMLElement>("a,button") ?? [],
          ),
        ].filter((n): n is HTMLElement => !!n);
        const i = enlaces.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && i === 0) {
          e.preventDefault();
          enlaces.at(-1)?.focus();
        } else if (!e.shiftKey && i === enlaces.length - 1) {
          e.preventDefault();
          enlaces[0]?.focus();
        }
      }
    }
    document.addEventListener("keydown", teclado);
    return () => document.removeEventListener("keydown", teclado);
  }, [menuAbierto]);
  const vistaActual = useRef(vista);
  const sinGuardar = useRef(false);
  const registrarCambios = useCallback((valor: boolean) => {
    sinGuardar.current = valor;
  }, []);
  useEffect(() => {
    const navegar = () => {
      if (
        sinGuardar.current &&
        !window.confirm(
          "Hay cambios sin guardar. ¿Deseas salir y descartarlos?",
        )
      ) {
        window.history.replaceState(
          null,
          "",
          window.location.pathname +
            window.location.search +
            vistaActual.current,
        );
        return;
      }
      sinGuardar.current = false;
      vistaActual.current = window.location.hash;
      if (window.innerWidth <= 800) setMenuAbierto(false);
      setVista(window.location.hash);
    };
    const antesDeSalir = (e: BeforeUnloadEvent) => {
      if (sinGuardar.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("hashchange", navegar);
    window.addEventListener("beforeunload", antesDeSalir);
    return () => {
      window.removeEventListener("hashchange", navegar);
      window.removeEventListener("beforeunload", antesDeSalir);
    };
  }, []);
  const almacenamiento =
    cuenta.rol === "superadmin" && vista === "#almacenamiento";
  const usuarios = cuenta.rol === "superadmin" && vista === "#usuarios";
  const publicidad = cuenta.rol === "superadmin" && vista === "#publicidad";
  const configuracion = cuenta.rol === "superadmin" && vista === "#configuracion";
  const catalogos = cuenta.rol === "superadmin" && vista === "#catalogos";
  const revision =
    ["supervisor", "superadmin"].includes(cuenta.rol) && vista === "#revision";
  const idRevision = ["supervisor", "superadmin"].includes(cuenta.rol)
    ? vista.match(/^#revision\/([a-f0-9-]{36})$/i)?.[1]
    : undefined;
  const adminPublicaciones =
    cuenta.rol === "superadmin" &&
    ["#publicaciones", "#papelera-publicaciones"].includes(vista);
  const papelera = cuenta.rol === "editor" && vista === "#papelera";
  const idPapelera =
    cuenta.rol === "editor"
      ? vista.match(/^#papelera\/([a-f0-9-]{36})$/i)?.[1]
      : undefined;
  const temas = cuenta.rol === "editor" && vista === "#mis-temas";
  const nueva = cuenta.rol === "editor" && vista === "#nueva-noticia";
  const biblioteca = cuenta.rol === "editor" && vista === "#biblioteca";
  const idNoticia =
    cuenta.rol === "editor"
      ? vista.match(/^#noticia\/([a-f0-9-]{36})$/i)?.[1]
      : undefined;
  const idPrevia =
    cuenta.rol === "editor"
      ? vista.match(/^#vista-previa\/([a-f0-9-]{36})$/i)?.[1]
      : undefined;
  const rutaPanel = comprobarRutaPanel(vista, cuenta.rol);
  const rutaRechazada = rutaPanel === "denegada" || rutaPanel === "inexistente";
  const tituloVista =
    rutaPanel === "denegada"
      ? "Acceso restringido"
      : rutaPanel === "inexistente"
        ? "Página no disponible"
        : notificaciones ? "Notificaciones" : vista === "#mi-perfil" ? "Mi perfil"
        : adminPublicaciones
          ? vista === "#papelera-publicaciones"
            ? "Papelera de publicaciones"
            : "Publicaciones"
          : papelera
            ? "Papelera"
            : idPapelera
              ? "Consultar tema en Papelera"
              : almacenamiento
                ? "Almacenamiento"
                : usuarios
                  ? "Usuarios"
                  : configuracion ? "Configuración general" : publicidad
                    ? "Publicidad"
                    : catalogos
                      ? "Catálogos"
                      : revision
                        ? "Bandeja de revisión"
                        : idRevision
                          ? "Revisar noticia"
                          : temas
                            ? "Mis temas"
                            : nueva
                              ? "Nueva noticia"
                              : biblioteca
                                ? "Biblioteca de imágenes"
                                : idNoticia
                                  ? "Noticia"
                                  : idPrevia
                                    ? "Vista previa privada"
                                    : "Inicio del personal";
  useEffect(() => {
    document.title = tituloVista + " · Portal de Noticias";
  }, [tituloVista]);
  useEffect(() => {
    const principal = document.getElementById("contenido");
    principal?.focus({ preventScroll: true });
    principal?.scrollIntoView?.({ block: "start" });
  }, [vista]);
  return (
    <div
      className={
        "panel panel-lateral" +
        (menuAbierto ? " menu-abierto" : " menu-cerrado")
      }
    >
      {movil && (
        <header className="cabecera cabecera-movil">
          <button
            ref={botonMenu}
            type="button"
            className="alternar-menu"
            aria-expanded={menuAbierto}
            aria-controls="menu-personal"
            aria-label={menuAbierto ? "Ocultar menú" : "Mostrar menú"}
            onClick={() => setMenuAbierto((v) => !v)}
          >
            <IconoPanel tipo="navegar" />
          </button>
          <div className="titulo-movil-panel">
            <span className="sello-panel" aria-hidden="true">
              PN
            </span>
            <div>
              <strong>Portal de Noticias</strong>
              <span>{tituloVista}</span>
            </div>
          </div>
        </header>
      )}
      <nav
        ref={menu}
        id="menu-personal"
        hidden={movil && !menuAbierto}
        className="navegacion-panel"
        aria-label="Panel del personal"
      >
        {movil && (
          <button
            type="button"
            className="cerrar-menu-movil"
            aria-label="Cerrar navegación"
            onClick={() => {
              setMenuAbierto(false);
              botonMenu.current?.focus();
            }}
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
        <div className="marca-lateral">
          <span className="sello-panel" aria-hidden="true">
            PN
          </span>
          <strong className="nombre-menu">Portal de Noticias</strong>
        </div>
        <div className="identidad-panel">
          <div className="nombre-menu datos-identidad">
            <span>{perfil.nombre}</span>
            <strong title={cuenta.nombre}>{cuenta.nombre}</strong>
          </div>
          {!movil && (
            <button
              ref={botonLateral}
              type="button"
              className="alternar-menu plegar-lateral"
              aria-expanded={menuAbierto}
              aria-controls="menu-personal"
              aria-label={menuAbierto ? "Ocultar menú" : "Mostrar menú"}
              title={menuAbierto ? "Mostrar solo iconos" : "Mostrar nombres"}
              onClick={() => setMenuAbierto((v) => !v)}
            >
              <IconoPanel tipo="menu" />
            </button>
          )}
        </div>
        {[
          {
            href: "#inicio",
            nombre: "Inicio",
            icono: "inicio",
            activo: rutaPanel === "inicio",
          },
          ...(cuenta.rol === "editor"
            ? [
                {
                  href: "#mis-temas",
                  nombre: "Mis temas",
                  icono: "temas",
                  activo: !!(temas || idNoticia || idPrevia),
                },
                {
                  href: "#nueva-noticia",
                  nombre: "Nueva noticia",
                  icono: "nueva",
                  activo: nueva,
                },
                {
                  href: "#biblioteca",
                  nombre: "Biblioteca de imágenes",
                  icono: "imagenes",
                  activo: biblioteca,
                },
                {
                  href: "#papelera",
                  nombre: "Papelera",
                  icono: "papelera",
                  activo: !!(papelera || idPapelera),
                },
              ]
            : cuenta.rol === "supervisor"
              ? [
                  {
                    href: "#revision",
                    nombre: "Bandeja de revisión",
                    icono: "revision",
                    activo: !!(revision || idRevision),
                  },
                ]
              : [
                  {
                    href: "#publicaciones",
                    nombre: "Publicaciones",
                    icono: "revision",
                    activo: adminPublicaciones || !!idRevision,
                  },
                  {
                    href: "#papelera-publicaciones",
                    nombre: "Papelera de publicaciones",
                    icono: "papelera",
                    activo: vista === "#papelera-publicaciones",
                  },
                  {
                    href: "#almacenamiento",
                    nombre: "Almacenamiento",
                    icono: "almacenamiento",
                    activo: almacenamiento,
                  },
                  {
                    href: "#usuarios",
                    nombre: "Usuarios",
                    icono: "usuarios",
                    activo: usuarios,
                  },
                  {
                    href: "#configuracion",
                    nombre: "Configuración general",
                    icono: "catalogos",
                    activo: configuracion,
                  },
                  {
                    href: "#publicidad",
                    nombre: "Publicidad",
                    icono: "publicidad",
                    activo: publicidad,
                  },
                  {
                    href: "#catalogos",
                    nombre: "Catálogos",
                    icono: "catalogos",
                    activo: catalogos,
                  },
                ]),
          { href: "#notificaciones", nombre: "Notificaciones", icono: "avisos", activo: notificaciones },
        ].map((item) => (
          <a
            key={item.href}
            href={item.href}
            onClick={() => {
              if (movil && item.href === vista) setMenuAbierto(false);
            }}
            aria-label={item.href === "#notificaciones" ? `Notificaciones, ${noLeidas} ${noLeidas === 1 ? "aviso sin leer" : "avisos sin leer"}` : item.nombre}
            title={item.nombre}
            aria-current={item.activo ? "page" : undefined}
          >
            <IconoPanel tipo={item.icono} />
            <span className="nombre-menu">{item.nombre}</span>{item.href === "#notificaciones" && noLeidas > 0 && <span className="contador-notificaciones" aria-hidden="true">{noLeidas > 99 ? "99+" : noLeidas}</span>}
          </a>
        ))}
        <div className="acciones-cuenta">
          <a href="#mi-perfil" aria-label="Mi perfil" title="Mi perfil" aria-current={vista === "#mi-perfil" ? "page" : undefined}><IconoPanel tipo="perfil" /><span className="nombre-menu">Mi perfil</span></a>
          <a href="/" aria-label="Portal público" title="Portal público">
            <IconoPanel tipo="publico" />
            <span className="nombre-menu">Portal público ↗</span>
          </a>
          <a
            href="/api/auth/logout"
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
          >
            <IconoPanel tipo="salir" />
            <span className="nombre-menu">Cerrar sesión</span>
          </a>
        </div>
      </nav>
      {movil && menuAbierto && (
        <button
          type="button"
          className="fondo-menu"
          aria-label="Cerrar menú lateral"
          tabIndex={-1}
          onClick={() => {
            setMenuAbierto(false);
            botonMenu.current?.focus();
          }}
        />
      )}
      <main
        id="contenido"
        tabIndex={-1}
        className="bienvenida"
        inert={movil && menuAbierto}
      >
        <div className="ruta">
          Personal <span aria-hidden="true">/</span> {tituloVista}
        </div>
        {aviso && (
          <div className="aviso" role="status">
            <div>
              <strong>Tu sesión está por vencer</strong>
              <p>Confirma que sigues aquí para continuar con la sesión.</p>
            </div>
            <button onClick={comprobar} disabled={verificando}>
              Mantener sesión
            </button>
          </div>
        )}
        {rutaRechazada ? (
          <section
            className="mensaje mensaje-denegada aviso-ruta-panel"
            role="alert"
            aria-labelledby="titulo-ruta-rechazada"
          >
            <h1 id="titulo-ruta-rechazada">{tituloVista}</h1>
            <p>
              {rutaPanel === "denegada"
                ? "Tu perfil no tiene permiso para abrir este espacio. Utiliza las opciones de tu menú."
                : "La dirección no corresponde a una página del panel. Comprueba el enlace o vuelve a tu inicio."}
            </p>
            <a className="boton-secundario" href="#inicio">
              Volver al inicio
            </a>
          </section>
        ) : notificaciones ? (
          <CentroNotificaciones key={vista} solicitudesIniciales={vista === "#solicitudes"} supervision={cuenta.rol !== "editor"} actividad={actividad} accesoRechazado={comprobar} actualizarContador={setNoLeidas} />
        ) : vista === "#mi-perfil" ? (
          <MiPerfil rol={cuenta.rol} actividad={actividad} accesoRechazado={comprobar} />
        ) : papelera ? (
          <MisTemas
            key="papelera"
            papelera
            accesoRechazado={comprobar}
            actividad={actividad}
          />
        ) : idPapelera ? (
          <>
            <p>
              <a href="#papelera">Volver a Papelera</a>
            </p>
            <div className="aviso-previa">
              <strong>Tema en Papelera · Solo consulta</strong>
              <p>
                Este contenido se conserva internamente. Para restaurarlo,
                vuelve a Papelera. No se publica desde esta vista.
              </p>
            </div>
            <VistaPrevia
              key={idPapelera}
              id={idPapelera}
              papelera
              actividad={actividad}
              accesoRechazado={comprobar}
            />
            <HistorialNoticia
              id={idPapelera}
              papelera
              revision={0}
              actividad={actividad}
              accesoRechazado={comprobar}
            />
          </>
        ) : almacenamiento ? (
          <AlmacenamientoAdmin
            actividad={actividad}
            accesoRechazado={comprobar}
          />
        ) : usuarios ? (
          <Usuarios
            accesoRechazado={comprobar}
            actividad={actividad}
            cambios={registrarCambios}
          />
        ) : configuracion ? (
          <ConfiguracionAdmin actividad={actividad} accesoRechazado={comprobar} cambios={registrarCambios} />
        ) : publicidad ? (
          <PublicidadAdmin actividad={actividad} accesoRechazado={comprobar} />
        ) : catalogos ? (
          <Catalogos
            accesoRechazado={comprobar}
            actividad={actividad}
            cambios={registrarCambios}
          />
        ) : adminPublicaciones ? (
          <MisTemas
            key={vista}
            administracion
            papelera={vista === "#papelera-publicaciones"}
            actividad={actividad}
            accesoRechazado={comprobar}
          />
        ) : revision ? (
          <BandejaRevision actividad={actividad} accesoRechazado={comprobar} />
        ) : idRevision ? (
          <RevisionNoticia
            administracion={cuenta.rol === "superadmin"}
            key={idRevision}
            id={idRevision}
            actividad={actividad}
            accesoRechazado={comprobar}
            cambios={registrarCambios}
          />
        ) : temas ? (
          <MisTemas
            key="mis-temas"
            accesoRechazado={comprobar}
            actividad={actividad}
          />
        ) : nueva ? (
          <NuevaNoticia
            actividad={actividad}
            accesoRechazado={comprobar}
            cambios={registrarCambios}
          />
        ) : idNoticia ? (
          <FormularioNoticia
            key={idNoticia}
            id={idNoticia}
            actividad={actividad}
            accesoRechazado={comprobar}
            cambios={registrarCambios}
          />
        ) : biblioteca ? (
          <BibliotecaImagenes
            actividad={actividad}
            accesoRechazado={comprobar}
          />
        ) : idPrevia ? (
          <>
            <p>
              <a href={"#noticia/" + idPrevia}>Volver a la noticia</a> ·{" "}
              <a href="#mis-temas">Mis temas</a>
            </p>
            <VistaPrevia
              id={idPrevia}
              actividad={actividad}
              accesoRechazado={comprobar}
            />
          </>
        ) : (
          <>
            <div className="saludo saludo-editorial">
              <span className="etiqueta">{perfil.nombre}</span>
              <h1>Bienvenido, <span>{cuenta.nombre}.</span></h1>
              <p>{perfil.descripcion}</p>
            </div>
            <Dashboard rol={cuenta.rol} />
            <p className="ayuda-perfil">
              Para solicitar un cambio de perfil o actualizar tu acceso,
              contacta con el Superadministrador.
            </p>
          </>
        )}
      </main>
      <footer className="pie-panel" inert={movil && menuAbierto}>
        Portal de Noticias <span>Acceso del personal</span>
      </footer>
    </div>
  );
}

export function App() {
  const [estado, setEstado] = useState<Estado>(estadoInicial);
  const [verificando, setVerificando] = useState(false);
  const [aviso, setAviso] = useState(false);
  const [ultimaActividad, setUltimaActividad] = useState(0);
  const registrarActividad = useCallback(() => {
    setUltimaActividad((valor) => valor + 1);
    setAviso(false);
  }, []);
  const peticion = useRef<AbortController | null>(null);
  const tuvoSesion = useRef(false);

  const comprobar = useCallback(() => {
    peticion.current?.abort();
    const controlador = new AbortController();
    peticion.current = controlador;
    setVerificando(true);
    void consultarSesion(controlador.signal)
      .then((resultado) => {
        if (controlador.signal.aborted) return;
        if (resultado.tipo === "anonima" && tuvoSesion.current)
          setEstado({ tipo: "vencida" });
        else setEstado(resultado);
        tuvoSesion.current = resultado.tipo === "autenticada";
        setAviso(false);
      })
      .catch(() => {
        if (!controlador.signal.aborted) setEstado({ tipo: "error" });
      })
      .finally(() => {
        if (peticion.current === controlador) setVerificando(false);
      });
  }, []);

  useEffect(() => {
    if (estadoInicial().tipo === "cargando") comprobar();
    return () => peticion.current?.abort();
  }, [comprobar]);

  useLayoutEffect(() => {
    if (estado.tipo !== "autenticada") return;
    const advertencia = window.setTimeout(() => setAviso(true), 28 * 60 * 1000);
    const vencimiento = window.setTimeout(comprobar, 30 * 60 * 1000);
    window.addEventListener("focus", comprobar);
    return () => {
      window.clearTimeout(advertencia);
      window.clearTimeout(vencimiento);
      window.removeEventListener("focus", comprobar);
    };
  }, [estado, comprobar, ultimaActividad]);

  useEffect(() => {
    if (estado.tipo !== "autenticada")
      document.title = "Acceso del personal · Portal de Noticias";
  }, [estado.tipo]);

  if (estado.tipo === "autenticada") {
    return (
      <>
        <a className="saltar" href="#contenido" onClick={irAlContenido}>
          Ir al contenido
        </a>
        <Bienvenida
          cuenta={estado.cuenta}
          verificando={verificando}
          aviso={aviso}
          comprobar={comprobar}
          actividad={registrarActividad}
        />
      </>
    );
  }

  const mensajes = {
    denegada: {
      titulo: "No se autorizó el acceso",
      texto:
        "Contacta con el Superadministrador para comprobar la autorización y el perfil de tu cuenta.",
    },
    vencida: {
      titulo: "Tu sesión ha finalizado",
      texto: "Vuelve a iniciar sesión para continuar con tu cuenta.",
    },
    error: {
      titulo: "No pudimos comprobar tu acceso",
      texto:
        "Comprueba tu conexión y vuelve a intentarlo. Si el problema continúa, contacta con el responsable del portal.",
    },
  };
  const mensaje =
    estado.tipo in mensajes
      ? mensajes[estado.tipo as keyof typeof mensajes]
      : null;

  return (
    <div className="acceso">
      <a className="saltar" href="#contenido" onClick={irAlContenido}>
        Ir al contenido
      </a>
      <header className="cabecera">
        <Marca />
        <span className="cabecera-acceso">Acceso del personal</span>
        <a href="/">Portal público ↗</a>
      </header>
      <main id="contenido" tabIndex={-1} className="acceso-principal">
        <section className="presentacion" aria-labelledby="titulo-acceso">
          <span className="etiqueta">Portal de Noticias</span>
          <h1 id="titulo-acceso">
            Tu espacio <br />
            de trabajo <br />
            <em>editorial.</em>
          </h1>
          <p>Accede al entorno del equipo editorial y administrativo.</p>
        </section>
        <section className="tarjeta-acceso" aria-labelledby="titulo-ingreso">
          <span className="icono-acceso" aria-hidden="true">
            ↗
          </span>
          <h2 id="titulo-ingreso">Ingreso del personal</h2>
          <p className="intro-acceso">
            Utiliza la cuenta autorizada para continuar.
          </p>
          {estado.tipo === "cargando" ? (
            <div className="cargando" role="status">
              <span className="indicador-carga" />
              Comprobando tu sesión…
            </div>
          ) : (
            <>
              {mensaje && (
                <div className={"mensaje mensaje-" + estado.tipo} role="alert">
                  <strong>{mensaje.titulo}</strong>
                  <p>{mensaje.texto}</p>
                </div>
              )}
              {estado.tipo === "error" ? (
                <button
                  className="boton-principal"
                  onClick={comprobar}
                  disabled={verificando}
                >
                  {verificando ? "Comprobando…" : "Volver a intentar"}
                  <span aria-hidden="true">→</span>
                </button>
              ) : (
                <a className="boton-principal" href="/api/auth/login">
                  {estado.tipo === "vencida"
                    ? "Volver a iniciar sesión"
                    : "Iniciar sesión"}
                  <span aria-hidden="true">→</span>
                </a>
              )}
              {estado.tipo === "denegada" && (
                <a className="otra-cuenta" href="/api/auth/logout">
                  Salir y usar otra cuenta
                </a>
              )}
            </>
          )}
          <div className="proveedor">
            <span className="punto" aria-hidden="true" />
            Acceso gestionado por Auth0
          </div>
          <div className="titulo-con-ayuda">
            <span>Ayuda para ingresar</span>
            <Ayuda nombre="¿Necesitas ayuda para ingresar?">
              <p>
                Selecciona en la pantalla de acceso el método habilitado para tu
                cuenta. Si tu cuenta no tiene autorización, solicita la
                habilitación al Superadministrador.
              </p>
            </Ayuda>
          </div>
        </section>
      </main>
      <footer className="pie-acceso">
        <span>Portal de Noticias</span>
        <span>Entorno del personal autorizado</span>
      </footer>
    </div>
  );
}
