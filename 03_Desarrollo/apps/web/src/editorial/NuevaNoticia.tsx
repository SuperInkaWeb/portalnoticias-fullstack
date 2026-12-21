import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import { formatos } from "./modelos";
import type { ContextoEditorial, Formato, Noticia } from "./modelos";
import { Ayuda } from "./Ayuda";
import "./editorial.css";
export function NuevaNoticia({
  actividad,
  accesoRechazado,
  cambios,
}: ContextoEditorial & { cambios: (valor: boolean) => void }) {
  const [titulo, setTitulo] = useState("");
  const [formato, setFormato] = useState<Formato>("nota");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const control = useRef(new AbortController());
  useEffect(() => {
    const c = new AbortController();
    control.current = c;
    return () => c.abort();
  }, []);
  useEffect(() => {
    cambios(!!titulo.trim());
    return () => cambios(false);
  }, [titulo, cambios]);
  async function crear(e: FormEvent) {
    e.preventDefault();
    if (guardando || !titulo.trim()) return;
    setGuardando(true);
    setError("");
    try {
      const noticia = await apiEditorial<Noticia>(
        "noticias/borradores",
        control.current.signal,
        "POST",
        { titulo: titulo.trim(), formato },
      );
      cambios(false);
      actividad();
      window.location.hash = "#noticia/" + noticia.id_noticia;
    } catch (fallo) {
      if (!control.current.signal.aborted) {
        if (esErrorAcceso(fallo)) accesoRechazado();
        else setError(mensajeError(fallo));
      }
    } finally {
      if (!control.current.signal.aborted) setGuardando(false);
    }
  }
  return (
    <section className="editorial" aria-labelledby="titulo-nueva">
      <div className="titulo-editorial">
        <div>
          <span className="etiqueta">Espacio del Editor</span>
          <h1 id="titulo-nueva">Nueva noticia</h1>
          <p>Crea un borrador para completar su contenido.</p>
        </div>
      </div>
      <form className="bloque-editorial" onSubmit={(e) => void crear(e)}>
        <header className="cabecera-bloque">
          <h2>Datos iniciales</h2>
          <Ayuda nombre="Cómo crear un borrador">
            <p>
              El título identifica tu tema y admite hasta 140 caracteres. El
              formato determina su presentación: nota, vídeo, galería o columna.
            </p>
            <p>
              Crear guarda un borrador privado. Después podrás completar el
              contenido, la clasificación y las firmas. Cada Editor puede
              mantener hasta cinco temas en preparación.
            </p>
          </Ayuda>
        </header>
        <fieldset disabled={guardando} className="campos-editoriales">
          <label>
            Título
            <input
              value={titulo}
              maxLength={140}
              required
              onChange={(e) => setTitulo(e.target.value)}
            />
          </label>
          <label>
            Formato
            <select
              value={formato}
              onChange={(e) => setFormato(e.target.value as Formato)}
            >
              {Object.entries(formatos).map(([valor, nombre]) => (
                <option key={valor} value={valor}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        {error && (
          <div className="mensaje mensaje-denegada" role="alert">
            {error}
          </div>
        )}
        <div className="acciones-editoriales">
          <button
            type="submit"
            className="boton-principal boton-editorial"
            disabled={guardando}
          >
            {guardando ? "Creando…" : "Crear borrador"}
          </button>
          <a href="#mis-temas">Volver a Mis temas</a>
        </div>
      </form>
    </section>
  );
}
