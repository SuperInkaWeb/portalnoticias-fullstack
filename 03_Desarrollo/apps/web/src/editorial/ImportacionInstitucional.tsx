import { useRef, useState } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";

type Resultado = {
  digest: string;
  preparadas: number;
  insertadas: number;
  existentes: number;
  responsable: string;
  articulos?: { titulo: string; seccion: string; categoria: string }[];
};
export function ImportacionInstitucional({
  actividad,
  accesoRechazado,
  completar,
}: {
  actividad: () => void;
  accesoRechazado: () => void;
  completar: () => void;
}) {
  const [manifiesto, setManifiesto] = useState<unknown>();
  const [resultado, setResultado] = useState<Resultado>();
  const [confirmacion, setConfirmacion] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [archivo, setArchivo] = useState("");
  const lectura = useRef(0);
  const selector = useRef<HTMLInputElement>(null);
  async function cargar(f?: File) {
    const id = ++lectura.current;
    setResultado(undefined);
    setConfirmacion("");
    setManifiesto(undefined);
    setError("");
    setArchivo(f?.name ?? "");
    if (!f) return;
    if (f.size > 1_900_000) {
      setError("El manifiesto supera el tamaño permitido.");
      return;
    }
    try {
      const datos = JSON.parse((await f.text()).replace(/^\uFEFF/, ""));
      if (id === lectura.current) {
        setManifiesto(datos);
        setArchivo(f.name);
      }
    } catch {
      if (id === lectura.current)
        setError("Selecciona un archivo JSON válido.");
    }
  }
  async function procesar(importar: boolean) {
    if (
      !manifiesto ||
      ocupado ||
      (importar && (!resultado || confirmacion !== "PUBLICAR 14 NOTICIAS"))
    )
      return;
    setOcupado(true);
    setError("");
    try {
      const respuesta = await apiEditorial<Resultado>(
        "administracion/importacion-institucional/" +
          (importar ? "importar" : "validar"),
        new AbortController().signal,
        "POST",
        {
          manifiesto,
          ...(importar ? { digest: resultado!.digest, confirmacion } : {}),
        },
      );
      setResultado(respuesta);
      actividad();
      if (importar) {
        setConfirmacion("");
        completar();
      }
    } catch (e) {
      if (esErrorAcceso(e)) accesoRechazado();
      else setError(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <details className="tarjeta-alta importacion-institucional">
      <summary>
        <strong>Importar noticias institucionales</strong>
      </summary>
      <p>
        La publicación requiere tu confirmación como Superadministrador.
      </p>
      <div className="selector-manifiesto">
        <label htmlFor="manifiesto-privado">Manifiesto privado JSON</label>
        <input
          id="manifiesto-privado"
          ref={selector}
          className="archivo-oculto"
          type="file"
          accept=".json,application/json"
          disabled={ocupado}
          onChange={(e) => void cargar(e.target.files?.[0])}
        />
        <span>{archivo || "Ningún archivo seleccionado"}</span>
        <small>Formato permitido: JSON · máximo 1,9 MB</small>
        <div className="acciones-manifiesto">
          <button type="button" className="boton-secundario" disabled={ocupado} onClick={() => selector.current?.click()}>
            {archivo ? "Reemplazar archivo" : "Seleccionar archivo"}
          </button>
          {archivo && <button type="button" className="boton-secundario" disabled={ocupado} onClick={() => {
            if (selector.current) selector.current.value = "";
            void cargar();
          }}>Quitar archivo</button>}
        </div>
      </div>
      {error && (
        <p role="alert" className="mensaje mensaje-denegada">
          {error}
        </p>
      )}
      <button
        className="boton-secundario"
        disabled={!manifiesto || ocupado}
        onClick={() => void procesar(false)}
      >
        Validar manifiesto
      </button>
      {resultado && (
        <div className="mensaje" role="status">
          <strong>
            {resultado.existentes
              ? "Lote institucional ya registrado."
              : "Manifiesto validado."}
          </strong>
          <p>
            {resultado.preparadas} artículos · {resultado.insertadas} publicados
            en esta operación · {resultado.existentes} ya importados ·
            Responsable {resultado.responsable}
          </p>
        </div>
      )}
      {resultado?.articulos && (
        <details>
          <summary>Consultar artículos validados</summary>
          <ol>
            {resultado.articulos.map((a, i) => (
              <li key={i}>
                <strong>{a.titulo}</strong> · {a.seccion} / {a.categoria}
              </li>
            ))}
          </ol>
        </details>
      )}
      {resultado && !resultado.existentes && !resultado.insertadas && (
        <div className="confirmacion-importacion">
          <label>
            Escribe PUBLICAR 14 NOTICIAS para confirmar
            <input
              value={confirmacion}
              onChange={(e) => setConfirmacion(e.target.value)}
              disabled={ocupado}
            />
          </label>
          <button
            className="boton-principal"
            disabled={ocupado || confirmacion !== "PUBLICAR 14 NOTICIAS"}
            onClick={() => void procesar(true)}
          >
            Importar y publicar
          </button>
        </div>
      )}
    </details>
  );
}
