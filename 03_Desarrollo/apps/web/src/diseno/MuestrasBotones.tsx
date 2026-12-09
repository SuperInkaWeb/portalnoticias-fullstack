import { useState } from "react";
import { useMetadatosPublicos } from "../publico/metadatos";
import "./muestras-botones.css";

const opciones = [
  {
    id: "suave",
    nombre: "01. Relieve suave",
    detalle:
      "Fondo neutro, borde fino y una sombra corta. Al presionarlo se hunde ligeramente. Mi recomendación para conservar claridad sin recargar la tabla.",
  },
  {
    id: "fino",
    nombre: "02. Borde y relieve mínimo",
    detalle:
      "Una alternativa más plana, con el relieve apenas visible. Conserva el mismo tamaño para cada acción.",
  },
  {
    id: "grupo",
    nombre: "03. Grupo de acciones",
    detalle:
      "Dos acciones dentro de una sola pieza. La separación es sutil y cada botón mantiene su propio estado al pulsarlo.",
  },
  {
    id: "iconos",
    nombre: "04. Iconos con relieve",
    detalle:
      "Botones cuadrados del mismo tamaño. El nombre aparece al pasar el cursor; las acciones usan iconos distintos y nombres accesibles.",
  },
];
const temas = [
  {
    titulo: "Una feria reúne a los artesanos del barrio",
    estado: "Borrador",
    accion: "Editar",
    icono: "editar",
    retirar: true,
  },
  {
    titulo: "La biblioteca abre sus puertas a la comunidad",
    estado: "Publicada",
    accion: "Consultar",
    icono: "consultar",
    retirar: false,
  },
];
function Icono({ tipo }: { tipo: string }) {
  const d =
    tipo === "papelera"
      ? "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"
      : tipo === "editar"
        ? "m4 16-1 5 5-1L20 8l-4-4ZM14 6l4 4"
        : "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0";
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
export function MuestrasBotones() {
  const [aviso, setAviso] = useState("");
  useMetadatosPublicos({
    titulo: "Comparativa de botones",
    descripcion: "Muestras visuales con tablas y datos ficticios.",
    noIndexar: true,
  });
  return (
    <main className="muestras-botones">
      <header className="encabezado-muestras">
        <a href="#personal">← Volver al panel</a>
        <p className="ceja-muestras">Comparativa de diseño</p>
        <h1>Acciones claras, filas ordenadas.</h1>
        <p>
          Cuatro opciones neutras para la columna Acción. Pasa el cursor, pulsa
          los botones o recórrelos con Tab para comparar el relieve y la
          respuesta.
        </p>
        <p className="nota-muestras">
          Los datos son ficticios. Ninguna acción consulta, cambia o elimina
          noticias reales.
        </p>
        <nav aria-label="Opciones de botones">
          {opciones.map((o) => (
            <a
              key={o.id}
              href={"#muestra-" + o.id}
              onClick={(e) => {
                e.preventDefault();
                document
                  .getElementById("muestra-" + o.id)
                  ?.scrollIntoView({ block: "start" });
              }}
            >
              {o.nombre}
            </a>
          ))}
        </nav>
      </header>
      <section
        className="muestra-estados"
        aria-labelledby="titulo-estados-simetricos"
      >
        <h2 id="titulo-estados-simetricos">Estados del mismo tamaño</h2>
        <p>
          Todos reservan dos líneas. «Pendiente de aprobación» se distribuye
          dentro del mismo bloque.
        </p>
        <div>
          {[
            ["Borrador", "tema-borrador"],
            ["Devuelta", "tema-devuelto"],
            ["Pendiente de aprobación", "tema-pendiente"],
            ["Cerrada", "tema-cerrado"],
          ].map(([nombre, clase]) => (
            <span key={nombre} className={"estado-tema " + clase}>
              {nombre}
            </span>
          ))}
        </div>
      </section>
      <p className="aviso-muestras" role="status" aria-live="polite">
        {aviso || "Prueba una acción para ver la respuesta de demostración."}
      </p>
      {opciones.map((o) => (
        <section
          key={o.id}
          id={"muestra-" + o.id}
          className={"opcion-muestra muestra-" + o.id}
          aria-labelledby={"titulo-muestra-" + o.id}
        >
          <h2 id={"titulo-muestra-" + o.id}>{o.nombre}</h2>
          <p>{o.detalle}</p>
          <div
            className="tabla-muestras-scroll"
            role="region"
            aria-label={"Tabla de " + o.nombre}
            tabIndex={0}
          >
            <table className="tabla-muestras">
              <caption className="solo-lectores">
                Noticias simuladas para comparar {o.nombre}
              </caption>
              <colgroup>
                <col />
                <col className="col-estado-muestra" />
                <col className="col-accion-muestra" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Noticia</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acción</th>
                </tr>
              </thead>
              <tbody>
                {temas.map((t) => (
                  <tr key={t.titulo}>
                    <td>
                      <strong>{t.titulo}</strong>
                      <small>Noticia de ejemplo</small>
                    </td>
                    <td>{t.estado}</td>
                    <td>
                      <div className="acciones-muestra">
                        <button
                          className="boton-muestra"
                          type="button"
                          title={t.accion}
                          aria-label={t.accion + ": " + t.titulo}
                          onClick={() =>
                            setAviso(
                              o.nombre +
                                ": " +
                                t.accion +
                                " «" +
                                t.titulo +
                                "». Solo es una demostración.",
                            )
                          }
                        >
                          <Icono tipo={t.icono} />
                          <span>{t.accion}</span>
                        </button>
                        <button
                          className="boton-muestra"
                          type="button"
                          disabled={!t.retirar}
                          title={
                            t.retirar
                              ? "Enviar a Papelera"
                              : "Una noticia publicada no se puede enviar a Papelera"
                          }
                          aria-label={"Enviar a Papelera: " + t.titulo}
                          onClick={() =>
                            setAviso(
                              o.nombre +
                                ": se mostraría la confirmación para enviar «" +
                                t.titulo +
                                "» a Papelera. No se ha retirado ningún tema.",
                            )
                          }
                        >
                          <Icono tipo="papelera" />
                          <span>Papelera</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </main>
  );
}
