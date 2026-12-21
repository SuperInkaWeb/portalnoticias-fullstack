import { ZONA_HORARIA_NEGOCIO } from "../zona-horaria";
import { useEffect, useState, useRef, useId } from "react";
import { apiEditorial, esErrorAcceso, mensajeError } from "./api-editorial";
import type { ContextoEditorial } from "./modelos";
import { Ayuda } from "./Ayuda";
import "./almacenamiento.css";

const bytesPorMB = 1_000_000n;
const limiteCuota = 1_000_000_000_000;
const mbLectura = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });

function pesoImagen(bytes: number, mostrarBytes: boolean) {
  const cantidad = bytes === 1 ? "1 byte" : `${bytes} bytes`;
  if (mostrarBytes) return cantidad;
  return bytes > 0 && bytes < 10_000
    ? `<0,01 MB (${cantidad})`
    : `${mbLectura.format(bytes / Number(bytesPorMB))} MB`;
}

function pesoProveedor(bytes: number | null) {
  if (bytes == null) return "No disponible";
  if (bytes >= 1_000_000_000) return `${mbLectura.format(bytes / 1_000_000_000)} GB`;
  if (bytes > 0 && bytes < 10_000) return "<0,01 MB";
  return `${mbLectura.format(bytes / 1_000_000)} MB`;
}

function ControlUnidades({
  mostrarBytes,
  alternar,
}: {
  mostrarBytes: boolean;
  alternar: () => void;
}) {
  return (
    <button type="button" className="boton-secundario" aria-pressed={mostrarBytes} onClick={alternar}>
      Mostrar bytes exactos
    </button>
  );
}

function cuotaEditable(bytes: number) {
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > limiteCuota) return "";
  const valor = BigInt(bytes);
  const fraccion = (valor % bytesPorMB).toString().padStart(6, "0").replace(/0+$/, "");
  return (valor / bytesPorMB).toString() + (fraccion ? "," + fraccion : "");
}

function convertirCuota(texto: string): number | null {
  const partes = texto.trim().match(/^(\d+)(?:[,.](\d{1,6}))?$/);
  if (!partes) return null;
  const entero = partes[1].replace(/^0+(?=\d)/, "");
  if (entero.length > 7) return null;
  const total = BigInt(entero) * bytesPorMB + BigInt((partes[2] ?? "").padEnd(6, "0"));
  return total <= BigInt(limiteCuota) ? Number(total) : null;
}
export type SaldoImagenes = {
  id_usuario: string;
  limite_bytes: number;
  consumo_bytes: number;
  reservado_bytes: number;
  disponible_bytes: number;
  almacenamiento_bytes: number;
  cantidad_imagenes: number;
  inicio: string;
  fin: string;
  zona_horaria: string;
  proximo_limite: boolean;
};
export function DatosAlmacenamiento({
  saldo,
  titulo = "Almacenamiento",
  administracion = false,
}: {
  saldo: SaldoImagenes;
  titulo?: string;
  administracion?: boolean;
}) {
  const [mostrarBytes, setMostrarBytes] = useState(false);
  const fecha = (f: string) =>
    new Date(f).toLocaleString("es-PE", { timeZone: ZONA_HORARIA_NEGOCIO });
  return (
    <section className="resumen-almacenamiento">
      <div className="titulo-con-ayuda">
        <h2>{titulo}</h2>
        <Ayuda nombre={administracion ? "Cómo interpretar la cuota de este Editor" : "Cómo funciona la cuota de imágenes"}>
          <p>
            {administracion ? "La cuota de este Editor limita" : "Tu cuota limita"} los archivos nuevos de cada periodo de 30 días
            consecutivos. Reutilizar una imagen no consume saldo. Cambiar el
            límite no reinicia el periodo.
          </p>
          <p>
            Las reservas corresponden a cargas en curso o pendientes de
            conciliación. Eliminar una imagen sin referencias libera
            almacenamiento cuando el proveedor lo confirma. Solo devuelve cuota
            si la carga corresponde al periodo actual.
          </p>
          <p>
            Las imágenes históricas cuentan en almacenamiento, sin consumo
            inicial. Horarios de Perú (America/Lima).
          </p>
        </Ayuda>
      </div>
      <ControlUnidades mostrarBytes={mostrarBytes} alternar={() => setMostrarBytes(v => !v)} />
      <dl className="metricas-almacenamiento">
        {([
          ["Cuota", saldo.limite_bytes], ["Consumo", saldo.consumo_bytes],
          ["Reservas", saldo.reservado_bytes], ["Disponible", saldo.disponible_bytes],
          ["Almacenamiento total", saldo.almacenamiento_bytes],
        ] as const).map(([etiqueta, bytes]) => (
          <div key={etiqueta}>
            <dt>{etiqueta}</dt>
            <dd>{pesoImagen(bytes, mostrarBytes)}</dd>
          </div>
        ))}
      </dl>
      <progress
        aria-label="Cuota utilizada"
        max={Math.max(1, saldo.limite_bytes)}
        value={Math.min(
          saldo.limite_bytes,
          saldo.consumo_bytes + saldo.reservado_bytes,
        )}
      />
      <p>{saldo.cantidad_imagenes} imágenes</p>
      <p>
        Periodo: {fecha(saldo.inicio)} — {fecha(saldo.fin)} (Perú)
      </p>
      <p>Próxima renovación: {fecha(saldo.fin)} (Perú)</p>
      {saldo.proximo_limite && (
        <p role="status">
          {administracion ? "La cuota de este Editor está próxima al límite o agotada." : "Tu cuota está próxima al límite o agotada. Contacta al Superadministrador si necesitas ampliarla."}
        </p>
      )}
    </section>
  );
}
type Fila = SaldoImagenes & { nombre_usuario: string; activo: boolean };
type Pagina = {
  pagina: number;
  total: number;
  total_paginas: number;
  elementos: Fila[];
  totales: {
    almacenamiento_bytes: number;
    cantidad_imagenes: number;
    consumo_bytes: number;
    reservado_bytes: number;
  };
};
export function AlmacenamientoAdmin({
  actividad,
  accesoRechazado,
}: ContextoEditorial) {
  const [datos, setDatos] = useState<Pagina | null>(null);
  const [mostrarBytes, setMostrarBytes] = useState(false);
  const [buscar, setBuscar] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [consulta, setConsulta] = useState({
    buscar: "",
    filtro: "todos",
    pagina: 1,
  });
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [elegido, setElegido] = useState<Fila | null>(null);
  useEffect(() => {
    const c = new AbortController();
    setError("");
    void apiEditorial<Pagina>(
      "administracion/almacenamiento?" +
        new URLSearchParams({
          buscar: consulta.buscar,
          filtro: consulta.filtro,
          pagina: String(consulta.pagina),
        }),
      c.signal,
    )
      .then((d) => {
        setDatos(d);
        actividad();
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          if (esErrorAcceso(e)) accesoRechazado();
          else setError(mensajeError(e));
        }
      });
    return () => c.abort();
  }, [consulta, revision, actividad, accesoRechazado]);
  return (
    <section className="editorial almacenamiento-admin">
      <div className="titulo-editorial"><div>
        <h1>Almacenamiento de editores</h1>
        <p>Cuotas individuales y periodos de 30 días · Perú.</p>
      </div></div>
      <UsoCloudinary />
      {datos && <section className="bloque-editorial">
        <div className="cabecera-almacenamiento">
          <h2>Almacenamiento interno del portal</h2>
          <ControlUnidades mostrarBytes={mostrarBytes} alternar={() => setMostrarBytes(v => !v)} />
        </div>
        <dl className="tarjetas-almacenamiento">
          <div><dt>Imágenes de todos los usuarios</dt><dd>{mbLectura.format(datos.totales.cantidad_imagenes)}</dd></div>
          <div><dt>Almacenado</dt><dd>{pesoImagen(datos.totales.almacenamiento_bytes, mostrarBytes)}</dd></div>
          <div><dt>Consumo del periodo de editores</dt><dd>{pesoImagen(datos.totales.consumo_bytes, mostrarBytes)}</dd></div>
          <div><dt>Reservas del periodo de editores</dt><dd>{pesoImagen(datos.totales.reservado_bytes, mostrarBytes)}</dd></div>
        </dl>
      </section>}
      <section className="bloque-editorial cuotas-individuales">
      <div className="titulo-con-ayuda">
        <h2>Cuotas individuales</h2>
        <Ayuda nombre="Cómo administrar las cuotas de los editores">
          <p>Busca al Editor por nombre y filtra según el saldo disponible. El límite y el consumo corresponden al periodo vigente de 30 días de cada Editor; el almacenamiento incluye sus archivos de periodos anteriores.</p>
          <p>Con Modificar cuota puedes consultar el próximo corte y cambiar el límite. El saldo disponible descuenta el consumo y las reservas, y un cambio de límite conserva el periodo y el consumo registrados.</p>
        </Ayuda>
      </div>
      <form
        className="acciones-editoriales filtros-almacenamiento"
        onSubmit={(e) => {
          e.preventDefault();
          setConsulta({ buscar, filtro, pagina: 1 });
        }}
      >
        <label className="campo-editorial">
          Buscar Editor
          <input value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        </label>
        <label className="campo-editorial">
          Saldo
          <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="todos">Todos</option>
            <option value="proximos">Próximos al límite</option>
            <option value="agotados">Agotados</option>
          </select>
        </label>
        <button className="boton-principal">Aplicar filtros</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {!datos && !error && <p role="status" className="cargando">Cargando almacenamiento…</p>}
      {datos && (
        <>
          <div className="tabla-temas-contenedor">
            <table className="tabla-temas tabla-cuotas">
              <thead>
                <tr>
                  <th>Editor</th>
                  <th>Cuota / Consumo</th>
                  <th>Disponible / Reservado</th>
                  <th>Almacenamiento</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {datos.elementos.map((f) => (
                  <tr key={f.id_usuario}>
                    <td>
                      {f.nombre_usuario}
                      {!f.activo && " (inactivo)"}
                    </td>
                    <td data-label="Cuota / Consumo">
                      <div className="par-cuota"><span>Cuota</span><strong>{pesoImagen(f.limite_bytes, mostrarBytes)}</strong></div>
                      <div className="par-cuota"><span>Consumo</span><strong>{pesoImagen(f.consumo_bytes, mostrarBytes)}</strong></div>
                    </td>
                    <td data-label="Disponible / Reservado">
                      <div className="par-cuota"><span>Disponible</span><strong>{pesoImagen(f.disponible_bytes, mostrarBytes)}</strong></div>
                      <div className="par-cuota"><span>Reservas</span><strong>{pesoImagen(f.reservado_bytes, mostrarBytes)}</strong></div>
                      {f.proximo_limite && <small>Próximo al límite</small>}
                    </td>
                    <td data-label="Almacenamiento">
                      {pesoImagen(f.almacenamiento_bytes, mostrarBytes)} ·{" "}
                      {f.cantidad_imagenes} imágenes
                    </td>
                    <td data-label="Acción">
                      <button
                        className="boton-secundario"
                        onClick={() => setElegido(f)}
                      >
                        Modificar cuota
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav
            className="acciones-editoriales"
            aria-label="Paginación almacenamiento"
          >
            <button
              disabled={consulta.pagina <= 1}
              onClick={() =>
                setConsulta((q) => ({ ...q, pagina: q.pagina - 1 }))
              }
            >
              Anterior
            </button>
            <span>
              {datos.pagina} / {Math.max(1, datos.total_paginas)}
            </span>
            <button
              disabled={consulta.pagina >= datos.total_paginas}
              onClick={() =>
                setConsulta((q) => ({ ...q, pagina: q.pagina + 1 }))
              }
            >
              Siguiente
            </button>
          </nav>
        </>
      )}
      </section>
      {elegido && (
        <CambiarCuota
          fila={elegido}
          cerrar={() => setElegido(null)}
          guardada={() => {
            setElegido(null);
            setRevision((r) => r + 1);
          }}
          accesoRechazado={accesoRechazado}
        />
      )}
    </section>
  );
}
function CambiarCuota({
  fila,
  cerrar,
  guardada,
  accesoRechazado,
}: {
  fila: Fila;
  cerrar: () => void;
  guardada: () => void;
  accesoRechazado: () => void;
}) {
  const d = useRef<HTMLDialogElement>(null);
  const [mb, setMb] = useState(() => cuotaEditable(fila.limite_bytes));
  const [nombre, setNombre] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const id = useId();
  const bytes = convertirCuota(mb);
  useEffect(() => {
    const modal = d.current;
    const origen = document.activeElement;
    modal?.showModal();
    return () => {
      modal?.close();
      if (origen instanceof HTMLElement) origen.focus();
    };
  }, []);
  async function guardar() {
    if (ocupado || bytes === null || nombre !== fila.nombre_usuario) return;
    setOcupado(true);
    setError("");
    try {
      await apiEditorial(
        `administracion/almacenamiento/${fila.id_usuario}/cuota`,
        new AbortController().signal,
        "PATCH",
        { limite_bytes: bytes, confirmacion_nombre: nombre },
      );
      guardada();
    } catch (e) {
      if (esErrorAcceso(e)) accesoRechazado();
      else setError(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <dialog
      ref={d}
      className="dialogo-catalogo dialogo-cuota"
      aria-label="Modificar cuota"
      onCancel={(e) => {
        e.preventDefault();
        if (!ocupado) cerrar();
      }}
    >
      <h2>Cuota de {fila.nombre_usuario}</h2>
      <DatosAlmacenamiento saldo={fila} titulo="Uso actual" administracion />
      <p>
        Modificar el límite no reinicia el periodo ni el consumo. Puedes
        reducirlo por debajo del consumo: no habrá saldo para cargas nuevas
        hasta su renovación.
      </p>
      <label className="campo-editorial">
        Límite en MB
        <input
          type="text"
          inputMode="decimal"
          value={mb}
          disabled={ocupado}
          aria-invalid={bytes === null || undefined}
          aria-describedby={id + "-ayuda" + (bytes === null ? " " + id + "-error" : "")}
          onChange={(e) => setMb(e.target.value)}
        />
      </label>
      <p id={id + "-ayuda"}>1 MB equivale a 1.000.000 bytes. Usa coma o punto y hasta seis decimales.</p>
      {bytes === null && <p className="error-campo-cuota" id={id + "-error"}>Ingresa una cuota de 0 a 1.000.000 MB, sin separadores de miles.</p>}
      <label className="campo-editorial">
        Equivalencia exacta en bytes
        <input value={bytes?.toString() ?? ""} readOnly />
      </label>
      <label className="campo-editorial">
        Escribe el nombre exacto para confirmar: {fila.nombre_usuario}
        <input value={nombre} disabled={ocupado} onChange={(e) => setNombre(e.target.value)} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="acciones-editoriales">
        <button type="button" className="boton-secundario" disabled={ocupado} onClick={cerrar}>
          Cancelar
        </button>
        <button
          className="boton-principal"
          disabled={ocupado || nombre !== fila.nombre_usuario || bytes === null}
          onClick={() => {
            void guardar();
          }}
        >
          Guardar cuota
        </button>
      </div>
    </dialog>
  );
}

type MetricaProveedor = { usado: number | null; limite: number | null };
type UsoProveedor = {
  datos: {
    plan: string | null; consultado_en: string; actualizado_en: string | null;
    almacenamiento: MetricaProveedor; transferencia: MetricaProveedor;
    transformaciones: MetricaProveedor; creditos: MetricaProveedor;
  } | null;
  desactualizado: boolean;
};

type IconoMetrica = "creditos" | "almacenamiento" | "transferencia" | "transformaciones";
function IconoConsumo({ tipo }: { tipo: IconoMetrica }) {
  const trazos: Record<IconoMetrica, string> = {
    creditos: "M13 2 4 14h7l-1 8 10-12h-8l1-8Z",
    almacenamiento: "M4 7v10c0 3 16 3 16 0V7M4 12c0 3 16 3 16 0M4 7c0-3 16-3 16 0S4 10 4 7Z",
    transferencia: "M4 8h16m-5-5 5 5-5 5M20 16H4m5-5-5 5 5 5",
    transformaciones: "M4 7V4h3m10 0h3v3M20 17v3h-3M7 20H4v-3M8 13l3-3 5 5",
  };
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={trazos[tipo]} /></svg>;
}

function UsoCloudinary() {
  const [uso, setUso] = useState<UsoProveedor | null>();
  useEffect(() => {
    const c = new AbortController();
    void apiEditorial<UsoProveedor>("administracion/almacenamiento/cloudinary", c.signal)
      .then(r => { if (!c.signal.aborted) setUso(r); })
      .catch(() => { if (!c.signal.aborted) setUso(null); });
    return () => c.abort();
  }, []);
  const datos = uso?.datos;
  const numero = (n: number | null) => n == null ? "No disponible" : mbLectura.format(n);
  const creditos = datos?.creditos;
  const comparable = creditos?.usado != null && creditos.limite != null;
  const porcentaje = comparable && creditos.limite! > 0 ? creditos.usado! / creditos.limite! * 100 : null;
  return <section className="bloque-editorial">
    <div className="cabecera-almacenamiento">
      <h2>Cloudinary</h2>
      <span>Entorno del proveedor</span>
    </div>
    {uso === undefined ? <p role="status">Consultando Cloudinary…</p> : !datos ? <p>Uso del proveedor no disponible.</p> : <>
      <p className="fecha-metricas">Plan {datos.plan ?? "no disponible"} · Consulta {new Date(datos.consultado_en).toLocaleString("es-PE", { timeZone: ZONA_HORARIA_NEGOCIO })} (Perú)</p>
      {datos.actualizado_en && <small>Actualización del proveedor {datos.actualizado_en}</small>}
      {uso?.desactualizado && <p role="status">Último resultado disponible · desactualizado.</p>}
      <div className="tarjeta-creditos">
        <div className="cabecera-almacenamiento">
          <h3><IconoConsumo tipo="creditos" /> Créditos</h3>
          <strong>{porcentaje === null ? "Porcentaje no disponible" : `${numero(porcentaje)} % utilizado`}</strong>
        </div>
        <dl className="resumen-creditos">
          <div><dt>Utilizados</dt><dd>{numero(datos.creditos.usado)}</dd></div>
          <div><dt>Disponibles</dt><dd>{numero(comparable ? Math.max(0, datos.creditos.limite! - datos.creditos.usado!) : null)}</dd></div>
          <div><dt>Límite</dt><dd>{numero(datos.creditos.limite)}</dd></div>
        </dl>
        {porcentaje !== null && <progress aria-label="Consumo de créditos" max={100} value={Math.min(100, porcentaje)} />}
        {comparable && datos.creditos.usado! > datos.creditos.limite! && <small>Exceso de {numero(datos.creditos.usado! - datos.creditos.limite!)} créditos</small>}
      </div>
      <dl className="tarjetas-almacenamiento proveedor-metricas">
        {([["Almacenamiento", "almacenamiento", datos.almacenamiento, pesoProveedor], ["Transferencia", "transferencia", datos.transferencia, pesoProveedor], ["Transformaciones", "transformaciones", datos.transformaciones, numero]] as const).map(([nombre, icono, m, formato]) => <div key={nombre}>
          <dt><IconoConsumo tipo={icono} /> {nombre}</dt><dd>{formato(m.usado)}</dd>
          <dd className="detalle-metrica">Límite {formato(m.limite)}</dd>
          {m.usado != null && m.limite != null && <dd className="detalle-metrica">{m.usado > m.limite ? "Exceso " + formato(m.usado - m.limite) : "Disponible " + formato(m.limite - m.usado)}</dd>}
        </div>)}
      </dl>
    </>}
  </section>;
}
