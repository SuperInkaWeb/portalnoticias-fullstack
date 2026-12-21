import type { CamposPropuesta } from "./propuesta";
import { Ayuda } from "./Ayuda";
export function PropuestaEditorial({
  datos,
  cambiar,
  formulario,
}: {
  datos: CamposPropuesta;
  cambiar: (valores: Partial<CamposPropuesta>) => void;
  formulario?: string;
}) {
  return (
    <section className="bloque-editorial" aria-labelledby="titulo-propuesta">
      <header className="cabecera-bloque">
        <h2 id="titulo-propuesta">Propuesta de publicación</h2>
        <Ayuda nombre="Cómo proponer la publicación">
          <p>
            Publicar al aprobar permite que el Supervisor apruebe y publique.
            Programar publicación propone una fecha y hora futuras que el
            Supervisor deberá confirmar.
          </p>
          <p>
            El retiro automático es opcional y debe ser posterior a la
            publicación. Las horas de este formulario son de Perú
            (UTC−05:00).
          </p>
          <p>
            Destacar es una propuesta; el Supervisor confirma si se destaca y su
            orden. Mostrar portada en tarjeta no elimina la imagen de la
            noticia.
          </p>
        </Ayuda>
      </header>
      <div
        className="modalidades-editoriales"
        role="group"
        aria-label="Modalidad de publicación"
      >
        <label className="opcion-modalidad">
          <input
            form={formulario}
            type="radio"
            name="modalidad-propuesta"
            aria-label="Publicar al aprobar"
            checked={datos.modalidad_propuesta === "inmediata"}
            onChange={() => {
              cambiar({
                modalidad_propuesta: "inmediata",
                publicacion_propuesta_en: "",
              });
            }}
          />
          <span>
            Publicar al aprobar
            <small>Publicación inmediata tras la aprobación.</small>
          </span>
        </label>
        <label className="opcion-modalidad">
          <input
            form={formulario}
            type="radio"
            name="modalidad-propuesta"
            aria-label="Programar publicación"
            checked={datos.modalidad_propuesta === "programada"}
            onChange={() => cambiar({ modalidad_propuesta: "programada" })}
          />
          <span>
            Programar publicación
            <small>Elige cuándo debe aparecer.</small>
          </span>
        </label>
      </div>
      <p className="hora-editorial">
        El Supervisor confirma tu propuesta · Horarios de Perú (UTC−05:00).
      </p>
      <div className="campos-editoriales dos-columnas">
        {datos.modalidad_propuesta === "programada" && (
          <label>
            Fecha y hora de publicación
            <input
              form={formulario}
              type="datetime-local"
              step="60"
              value={datos.publicacion_propuesta_en}
              onChange={(e) =>
                cambiar({ publicacion_propuesta_en: e.target.value })
              }
            />
            <small>
              Debe ser futura al enviar. Puedes completarla antes del envío.
            </small>
          </label>
        )}
      </div>
      <details
        className="opciones-publicacion"
        open={
          !!datos.retiro_propuesto_en ||
          datos.destacado_propuesto ||
          !datos.mostrar_portada_en_tarjeta
        }
      >
        <summary>
          Opciones adicionales <span>Retiro automático y portada</span>
        </summary>
        <div className="campos-editoriales dos-columnas">
          <label>
            Retiro automático (opcional)
            <input
              form={formulario}
              type="datetime-local"
              step="60"
              value={datos.retiro_propuesto_en}
              onChange={(e) => cambiar({ retiro_propuesto_en: e.target.value })}
            />
            <small>
              Déjalo vacío para proponer una publicación sin retiro automático.
            </small>
          </label>
        </div>
        <div className="preferencias-propuesta">
          <label>
            <input
              form={formulario}
              type="checkbox"
              checked={datos.destacado_propuesto}
              onChange={(e) =>
                cambiar({ destacado_propuesto: e.target.checked })
              }
            />
            Proponer destacar en portada
          </label>
          <label>
            <input
              form={formulario}
              type="checkbox"
              checked={datos.mostrar_portada_en_tarjeta}
              onChange={(e) =>
                cambiar({ mostrar_portada_en_tarjeta: e.target.checked })
              }
            />
            Mostrar portada en la tarjeta
          </label>
        </div>
      </details>
      <p className="nota-propuesta">
        Guarda la propuesta con <strong>Guardar borrador</strong>. El envío a
        revisión se confirma por separado.
      </p>
    </section>
  );
}
