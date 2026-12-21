import { portadaCompatible } from "./validacion-imagen";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import type { ContextoEditorial, Formato, Recurso, Uso } from "./modelos";
import { SeleccionarImagen } from "./BibliotecaImagenes";
import { Ayuda } from "./Ayuda";
import { urlImagen } from "./seguridad-html";
type Funcion = "portada" | "contenido" | "galeria";
type Seleccion = {
  clave: string;
  id_recurso_multimedia: string;
  funcion: Funcion;
  texto_alternativo: string;
  credito: string;
  pie: string;
  recurso: Recurso;
};
function desdeUsos(usos: Uso[]): Seleccion[] {
  return usos
    .filter((u) => u.recurso.tipo === "imagen")
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
    .map((u) => ({
      clave: crypto.randomUUID(),
      id_recurso_multimedia: u.id_recurso_multimedia,
      funcion: u.funcion as Funcion,
      texto_alternativo: u.texto_alternativo ?? "",
      credito: u.credito ?? "",
      pie: u.pie ?? "",
      recurso: u.recurso,
    }));
}
export function datosImagenes(imagenes: Seleccion[]) {
  let orden = 0;
  return imagenes.map((i) => ({
    id_recurso_multimedia: i.id_recurso_multimedia,
    funcion: i.funcion,
    ...(i.funcion === "galeria" ? { orden: ++orden } : {}),
    texto_alternativo: i.texto_alternativo.trim(),
    credito: i.credito.trim(),
    pie: i.pie.trim() || null,
  }));
}
export function ImagenesNoticia({
  idNoticia,
  idVersion,
  usos,
  formato,
  bloqueado,
  cambios,
  procesando,
  guardado,
  accionesExternas = false,
  ...contexto
}: ContextoEditorial & {
  idNoticia: string;
  idVersion: string;
  usos: Uso[];
  formato: Formato | null;
  bloqueado: boolean;
  cambios: (p: boolean) => void;
  procesando: (p: boolean) => void;
  guardado: (usos: Uso[]) => void;
  accionesExternas?: boolean;
}) {
  const [seleccion, setSeleccion] = useState<Seleccion[]>(() =>
    desdeUsos(usos),
  );
  const original = useRef(JSON.stringify(datosImagenes(seleccion)));
  const [biblioteca, setBiblioteca] = useState(false);
  const [funcion, setFuncion] = useState<Funcion>(
    formato === "galeria" ? "galeria" : "portada",
  );
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const control = useRef(new AbortController());
  const pendiente =
    JSON.stringify(datosImagenes(seleccion)) !== original.current;
  useEffect(() => {
    const c = new AbortController();
    control.current = c;
    return () => c.abort();
  }, []);
  useEffect(() => {
    cambios(pendiente);
    return () => cambios(false);
  }, [pendiente, cambios]);
  useEffect(() => {
    procesando(ocupado);
    return () => procesando(false);
  }, [ocupado, procesando]);
  function modificar(
    clave: string,
    campo: "texto_alternativo" | "credito" | "pie",
    valor: string,
  ) {
    setSeleccion((s) =>
      s.map((i) => (i.clave === clave ? { ...i, [campo]: valor } : i)),
    );
    setMensaje("");
  }
  function agregar(recurso: Recurso, destino: Funcion) {
    setError("");
    setMensaje("");
    if (
      seleccion.some(
        (i) =>
          i.id_recurso_multimedia === recurso.id_recurso_multimedia &&
          i.funcion === destino,
      )
    ) {
      setError("Esta imagen ya está seleccionada con esa función.");
      return;
    }
    if (
      destino === "portada" &&
      !portadaCompatible(recurso.ancho_px, recurso.alto_px)
    ) {
      setError(
        "La portada requiere al menos 1280 × 720 píxeles y proporción exacta 16:9.",
      );
      return;
    }
    if (
      destino === "portada" &&
      seleccion.some((i) => i.funcion === "portada")
    ) {
      setError("Quita la portada anterior antes de seleccionar otra.");
      return;
    }
    if (
      destino === "galeria" &&
      seleccion.filter((i) => i.funcion === "galeria").length >= 10
    ) {
      setError("La galería admite hasta diez imágenes.");
      return;
    }
    setSeleccion((s) => [
      ...s,
      {
        clave: crypto.randomUUID(),
        id_recurso_multimedia: recurso.id_recurso_multimedia,
        funcion: destino,
        texto_alternativo: "",
        credito: recurso.credito_origen ?? "",
        pie: "",
        recurso,
      },
    ]);
  }
  function mover(indice: number, cambio: number) {
    setSeleccion((s) => {
      const lista = [...s];
      [lista[indice], lista[indice + cambio]] = [
        lista[indice + cambio],
        lista[indice],
      ];
      return lista;
    });
  }
  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (ocupado || bloqueado) return;
    setError("");
    setMensaje("");
    if (
      formato === "galeria" &&
      seleccion.some(
        (i) =>
          i.funcion === "portada" &&
          !seleccion.some(
            (g) =>
              g.funcion === "galeria" &&
              g.id_recurso_multimedia === i.id_recurso_multimedia,
          ),
      )
    ) {
      setError("La portada de una galería debe pertenecer a su selección.");
      return;
    }
    if (
      seleccion.some((i) => !i.texto_alternativo.trim() || !i.credito.trim())
    ) {
      setError("Completa el texto alternativo y el crédito de cada imagen.");
      return;
    }
    setOcupado(true);
    try {
      const r = await apiEditorial<{ imagenes: Uso[] }>(
        "noticias/" + idNoticia + "/versiones/" + idVersion + "/imagenes",
        control.current.signal,
        "PUT",
        { imagenes: datosImagenes(seleccion) },
      );
      if (control.current.signal.aborted) return;
      const nuevos = desdeUsos(r.imagenes);
      original.current = JSON.stringify(datosImagenes(nuevos));
      setSeleccion(nuevos);
      guardado(r.imagenes);
      contexto.actividad();
      setMensaje(
        "Imágenes guardadas en esta versión. Los archivos siguen disponibles en la biblioteca.",
      );
    } catch (fallo) {
      if (!control.current.signal.aborted) {
        if (esErrorAcceso(fallo)) contexto.accesoRechazado();
        else setError(mensajeError(fallo));
      }
    } finally {
      if (!control.current.signal.aborted) setOcupado(false);
    }
  }
  return (
    <section
      id="imagenes-noticia"
      tabIndex={-1}
      className="bloque-editorial"
      aria-label="Imágenes de la versión"
    >
      {seleccion.some(
        (i) =>
          i.funcion === "portada" &&
          !portadaCompatible(i.recurso.ancho_px, i.recurso.alto_px),
      ) && (
        <p role="alert" className="mensaje">
          La portada guardada no cumple 1280 × 720 px y proporción 16:9.
          Reemplázala antes de enviar o publicar esta versión.
        </p>
      )}
      <header className="cabecera-bloque">
        <h2>Imágenes de esta versión</h2>
        <Ayuda nombre="Cómo gestionar las imágenes de esta versión">
          <p>
            Seleccionar reutiliza un archivo de tu biblioteca personal. El texto
            alternativo describe la imagen para lectores de pantalla; el crédito
            identifica su autor o procedencia. El pie es opcional.
          </p>
          <p>
            Se admite una portada y hasta diez imágenes de galería, ordenadas.
            Quitar desvincula la imagen de esta versión, conservando el archivo
            en la biblioteca de quien lo subió. Pulsa Guardar imágenes para
            confirmar los cambios.
          </p>
        </Ayuda>
      </header>
      <form id={"imagenes-" + idVersion} onSubmit={(e) => void guardar(e)}>
        <fieldset disabled={bloqueado || ocupado} className="sin-borde">
          <div className="acciones-editoriales">
            <label className="campo-editorial">
              Añadir imagen como
              <select
                value={funcion}
                onChange={(e) => setFuncion(e.target.value as Funcion)}
              >
                <option value="portada">Portada</option>
                <option value="contenido">Contenido</option>
                <option value="galeria">Galería</option>
              </select>
            </label>
            <button
              type="button"
              className="boton-secundario"
              onClick={() => setBiblioteca(true)}
            >
              Seleccionar de biblioteca
            </button>
          </div>
          {!seleccion.length && (
            <p>No hay imágenes seleccionadas para esta versión.</p>
          )}
          <div className="imagenes-seleccionadas">
            {seleccion.map((i, indice) => (
              <article key={i.clave} className="imagen-seleccionada">
                <div>
                  {urlImagen(i.recurso.ubicacion) && (
                    <img
                      src={urlImagen(i.recurso.ubicacion)}
                      alt=""
                      loading="lazy"
                    />
                  )}
                  <strong>
                    {i.funcion === "galeria"
                      ? "Galería · " +
                        (seleccion
                          .slice(0, indice)
                          .filter((a) => a.funcion === "galeria").length +
                          1)
                      : i.funcion === "portada"
                        ? "Portada"
                        : "Contenido"}
                  </strong>
                  <p>
                    {i.recurso.ancho_px} × {i.recurso.alto_px} px
                  </p>
                </div>
                <div className="campos-editoriales">
                  <label>
                    Texto alternativo
                    <input
                      required
                      maxLength={1000}
                      value={i.texto_alternativo}
                      onChange={(e) =>
                        modificar(i.clave, "texto_alternativo", e.target.value)
                      }
                    />
                  </label>
                  <label>
                    Crédito editorial
                    <input
                      required
                      maxLength={500}
                      value={i.credito}
                      onChange={(e) =>
                        modificar(i.clave, "credito", e.target.value)
                      }
                    />
                  </label>
                  <label>
                    Pie de imagen (opcional)
                    <textarea
                      maxLength={2000}
                      value={i.pie}
                      onChange={(e) =>
                        modificar(i.clave, "pie", e.target.value)
                      }
                    />
                  </label>
                  <div className="acciones-editoriales">
                    <button
                      className="accion-catalogo"
                      type="button"
                      aria-label={"Quitar imagen " + (indice + 1)}
                      onClick={() =>
                        setSeleccion((s) =>
                          s.filter((a) => a.clave !== i.clave),
                        )
                      }
                    >
                      Quitar de la versión
                    </button>
                    {i.funcion === "galeria" && (
                      <>
                        <button
                          className="accion-catalogo"
                          type="button"
                          disabled={indice === 0}
                          aria-label={"Subir imagen " + (indice + 1)}
                          onClick={() => mover(indice, -1)}
                        >
                          ↑ Subir
                        </button>
                        <button
                          className="accion-catalogo"
                          type="button"
                          disabled={indice === seleccion.length - 1}
                          aria-label={"Bajar imagen " + (indice + 1)}
                          onClick={() => mover(indice, 1)}
                        >
                          ↓ Bajar
                        </button>
                        {!seleccion.some((a) => a.funcion === "portada") && (
                          <button
                            type="button"
                            className="accion-catalogo"
                            onClick={() => agregar(i.recurso, "portada")}
                          >
                            Usar también como portada
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
          <div className="acciones-editoriales">
            {!accionesExternas && (
              <button
                type="submit"
                className="boton-principal boton-editorial"
                disabled={!pendiente}
              >
                {ocupado ? "Guardando…" : "Guardar imágenes"}
              </button>
            )}
            <span>
              {pendiente
                ? "Imágenes con cambios sin guardar."
                : "Sin cambios en las imágenes."}
            </span>
          </div>
        </fieldset>
      </form>
      {error && (
        <p role="alert" className="mensaje mensaje-denegada">
          {error}
        </p>
      )}
      {mensaje && (
        <p role="status" className="mensaje">
          {mensaje}
        </p>
      )}
      {biblioteca && (
        <SeleccionarImagen
          {...contexto}
          cerrar={() => setBiblioteca(false)}
          seleccionar={(r) => {
            agregar(r, funcion);
            setBiblioteca(false);
          }}
        />
      )}
    </section>
  );
}
