import { IconoPanel } from "../PanelInicio";
import { useState } from "react";
import { useMetadatosPublicos } from "../publico/metadatos";
import "./muestras-barra.css";

const secciones = [
  ["inicio", "Inicio"],
  ["temas", "Mis temas"],
  ["nueva", "Nueva noticia"],
  ["imagenes", "Biblioteca de imágenes"],
  ["papelera", "Papelera"],
] as const;
const opciones = [
  {
    id: "lineal",
    nombre: "01. Línea fina y esquinas suaves",
    detalle:
      "Iconos abiertos y ligeros, una selección discreta y menos contornos. Es la opción más cercana al panel actual, con un acabado más suave.",
  },
  {
    id: "pastillas",
    nombre: "02. Pastillas y acentos suaves",
    detalle:
      "Selección en forma de pastilla, iconos con un fondo tenue y separación más generosa entre las opciones.",
  },
  {
    id: "isla",
    nombre: "03. Barra flotante",
    detalle:
      "Una pieza blanca con bordes redondeados y sombra ligera. Los iconos circulares suavizan el aspecto de la barra compacta.",
  },
];

function EjemploBarra({ opcion }: { opcion: (typeof opciones)[number] }) {
  const [compacta, setCompacta] = useState(false);
  const [seleccion, setSeleccion] = useState("Mis temas");
  return (
    <section
      className={"ejemplo-barra variante-" + opcion.id}
      aria-labelledby={"titulo-barra-" + opcion.id}
    >
      <h2 id={"titulo-barra-" + opcion.id}>{opcion.nombre}</h2>
      <p>{opcion.detalle}</p>
      <div className={"escenario-barra" + (compacta ? " barra-compacta" : "")}>
        <nav className="barra-simulada" aria-label={"Menú de " + opcion.nombre}>
          <div className="marca-simulada">
            <span aria-hidden="true">pn</span>
            <strong className="texto-barra">Portal de Noticias</strong>
          </div>
          <div className="perfil-simulado">
            <div className="texto-barra">
              <small>Editor</small>
              <strong>Equipo editorial</strong>
            </div>
            <button
              type="button"
              title={compacta ? "Mostrar nombres" : "Mostrar solo iconos"}
              aria-label={
                (compacta ? "Expandir " : "Compactar ") + opcion.nombre
              }
              aria-expanded={!compacta}
              onClick={() => setCompacta((v) => !v)}
            >
              <IconoPanel tipo="menu" />
            </button>
          </div>
          <div className="opciones-barra">
            {secciones.map(([tipo, nombre]) => (
              <button
                key={tipo}
                type="button"
                title={nombre}
                aria-label={nombre}
                aria-pressed={seleccion === nombre}
                onClick={() => setSeleccion(nombre)}
              >
                <span className="icono-barra">
                  <IconoPanel tipo={tipo} />
                </span>
                <span className="texto-barra">{nombre}</span>
              </button>
            ))}
          </div>
          <div className="pie-barra">
            <button
              type="button"
              title="Portal público"
              aria-label="Portal público"
              onClick={() => setSeleccion("Portal público")}
            >
              <span className="icono-barra">
                <IconoPanel tipo="publico" />
              </span>
              <span className="texto-barra">Portal público ↗</span>
            </button>
            <button
              type="button"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              onClick={() => setSeleccion("Cerrar sesión (simulación)")}
            >
              <span className="icono-barra">
                <IconoPanel tipo="salir" />
              </span>
              <span className="texto-barra">Cerrar sesión</span>
            </button>
          </div>
        </nav>
        <div className="contenido-barra">
          <span className="etiqueta-simulacion">Vista simulada</span>
          <h3>{seleccion}</h3>
          <p>
            Prueba las opciones y el botón de compactar para comparar la forma,
            los iconos y el movimiento del menú.
          </p>
          <div className="espacio-simulado">
            <span>Tu espacio de trabajo</span>
            <div />
            <div />
            <div />
          </div>
          <small>No se consulta ni modifica información real.</small>
        </div>
      </div>
    </section>
  );
}
export function MuestrasBarra() {
  useMetadatosPublicos({
    titulo: "Comparativa de barras laterales",
    descripcion: "Opciones visuales de menús e iconos con datos ficticios.",
    noIndexar: true,
  });
  return (
    <main className="muestras-barras">
      <header>
        <a href="#personal">← Volver al panel</a>
        <p className="ceja-barras">Comparativa de diseño</p>
        <h1>Una barra más ligera.</h1>
        <p>
          Tres estilos para probar en modo completo y compacto. La barra real se
          mantiene como está mientras eliges.
        </p>
        <a href="#botones">Ver los botones y estados elegidos →</a>
      </header>
      {opciones.map((o) => (
        <EjemploBarra key={o.id} opcion={o} />
      ))}
    </main>
  );
}
