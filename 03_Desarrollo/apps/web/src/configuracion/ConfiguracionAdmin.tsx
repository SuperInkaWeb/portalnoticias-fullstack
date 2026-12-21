import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { apiEditorial, esErrorAcceso, mensajeError } from '../editorial/api-editorial';
import type { ContextoEditorial } from '../editorial/modelos';
import { Ayuda } from '../editorial/Ayuda';
import { inicial, iconosSociales, type Configuracion, type IconoSocial } from './modelos';
import { IconoRed } from './IconoRed';
import './configuracion.css';

type RedSocial = Configuracion['enlaces_sociales'][number];
type EdicionRed = { indice: number; quitar: boolean; red: RedSocial };
type TipoImagen = "Logo" | "Favicon";
const etiquetasIcono: Record<IconoSocial, string> = {
  facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', x: 'X',
  youtube: 'YouTube', linkedin: 'LinkedIn', generico: 'Sin icono',
};

export function ConfiguracionAdmin({ actividad, accesoRechazado, cambios }: ContextoEditorial & { cambios?: (valor: boolean) => void }) {
  const [datos, setDatos] = useState<Configuracion | null>(null);
  const [estado, setEstado] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [reintento, setReintento] = useState(0);
  const [logo, setLogo] = useState<File | null>(null);
  const [favicon, setFavicon] = useState<File | null>(null);
  const [edicionImagen, setEdicionImagen] = useState<TipoImagen | null>(null);
  const [imagenEditada, setImagenEditada] = useState({ Logo: false, Favicon: false });
  const [edicionRed, setEdicionRed] = useState<EdicionRed | null>(null);
  const operaciones = useRef(new AbortController());
  useEffect(() => {
    const c = new AbortController(); operaciones.current = c;
    void apiEditorial<Configuracion>('administracion/configuracion', c.signal).then(d => {
      if (!c.signal.aborted) { setDatos(d); actividad(); }
    }).catch(e => { if (!c.signal.aborted) { if (esErrorAcceso(e)) accesoRechazado(); else setError(mensajeError(e)); } });
    return () => { c.abort(); cambios?.(false); };
  }, [actividad, accesoRechazado, cambios, reintento]);
  function cambiar<K extends keyof Configuracion>(campo: K, valor: Configuracion[K]) {
    setDatos(d => d && ({ ...d, [campo]: valor })); cambios?.(true); setEstado('');
  }
  async function guardar(e: FormEvent) {
    e.preventDefault(); if (!datos || ocupado) return;
    setOcupado(true); setError(''); setEstado('');
    try {
      const form = new FormData();
      form.set('configuracion', JSON.stringify(datos));
      if (logo) form.set('logo', logo);
      if (favicon) form.set('favicon', favicon);
      const respuesta = await apiEditorial<Configuracion>('administracion/configuracion' + (logo || favicon ? '/imagenes' : ''), operaciones.current.signal, 'PUT', logo || favicon ? form : datos);
      if (!operaciones.current.signal.aborted) { setDatos(respuesta); setLogo(null); setFavicon(null); setImagenEditada({ Logo: false, Favicon: false }); cambios?.(false); actividad(); setEstado('Configuración guardada.'); }
    } catch (e) { if (!operaciones.current.signal.aborted) { if (esErrorAcceso(e)) accesoRechazado(); else setError(errorConfiguracion(e)); } }
    finally { if (!operaciones.current.signal.aborted) setOcupado(false); }
  }
  const campos: [keyof Configuracion, string, string, number][] = [
    ['nombre_portal', 'Nombre del portal', 'text', 120], ['lema', 'Lema', 'text', 200],
    ['correo_contacto', 'Correo de contacto', 'email', 254], ['telefono_contacto', 'Teléfono de contacto', 'tel', 40],
  ];
  return <section className="editorial configuracion-admin">
    <header className="titulo-editorial">
      <div><h1>Configuración general</h1><p>Edita la identidad, el contacto y los textos institucionales del portal.</p></div>
      <a className="boton-secundario" href="#publicidad">Administrar publicidad</a>
    </header>
    {error && <div className="mensaje mensaje-denegada" role="alert">{error}{!datos && <button type="button" className="boton-secundario" onClick={() => { setError(''); setReintento(n => n + 1); }}>Reintentar carga</button>}</div>}
    {estado && <p className="mensaje" role="status">{estado}</p>}
    {!datos && !error && <p className="cargando" role="status">Cargando configuración…</p>}
    {datos && <form className="formulario-configuracion" onSubmit={guardar}>
      <div className="columna-configuracion">
      <fieldset className="bloque-editorial campos-configuracion" disabled={ocupado}><legend>Portal y contacto</legend>
        <div className="ancho-completo ayuda-configuracion"><Ayuda nombre="Ayuda de identidad y contacto">
          <p>El nombre y el lema identifican el portal. El correo y el teléfono son datos de contacto que se muestran al público si los completas.</p>
          <p>Para cada imagen puedes indicar una URL HTTPS, una ruta local absoluta o seleccionar un archivo.</p>
          <dl>
            <dt>Logo</dt><dd>Identifica al portal. PNG, JPG, JPEG o WebP, de 64–1600 px de ancho y 32–800 px de alto. Máximo 1 MB (1.000.000 bytes).</dd>
            <dt>Favicon</dt><dd>Aparece en la pestaña del navegador. PNG cuadrado de 32 × 32, 48 × 48 o 64 × 64 px. Máximo 100 KB (100.000 bytes).</dd>
          </dl>
          <p>Selecciona imágenes estáticas, sin animación. La comprobación local revisa su formato, dimensiones y peso. Guarda la configuración para aplicar los cambios y confirmar la carga en el servidor.</p>
        </Ayuda></div>
        {campos.map(([campo, etiqueta, tipo, maximo]) => <label className="campo-editorial" key={campo}>{etiqueta}<input type={tipo} maxLength={maximo} required={campo === 'nombre_portal'} value={String(datos[campo] ?? '')} onChange={e => cambiar(campo, e.target.value || null)} /></label>)}
        <div className="ancho-completo recursos-institucionales">
          <FilaImagenInstitucional tipo="Logo" url={datos.logo_url} archivo={logo} pendiente={imagenEditada.Logo} editar={() => setEdicionImagen("Logo")} />
          <FilaImagenInstitucional tipo="Favicon" url={datos.favicon_url} archivo={favicon} pendiente={imagenEditada.Favicon} editar={() => setEdicionImagen("Favicon")} />
        </div>
      </fieldset>
      <fieldset className="bloque-editorial campos-configuracion textos-configuracion" disabled={ocupado}><legend>Descripción y textos legales</legend>
        <div className="ayuda-configuracion"><Ayuda nombre="Ayuda de descripción y textos legales"><p>La descripción institucional presenta la organización en el portal. La política de privacidad y los términos y condiciones se consultan desde los enlaces del pie de página. Escribe el contenido completo que deba quedar disponible al público.</p></Ayuda></div>
        {([['descripcion_institucional', 'Descripción institucional', 3000], ['politica_privacidad', 'Política de privacidad', 50000], ['terminos_condiciones', 'Términos y condiciones', 50000]] as const).map(([campo, etiqueta, maximo]) => <label className="campo-editorial" key={campo}>{etiqueta}<textarea rows={5} maxLength={maximo} value={datos[campo] ?? ''} onChange={e => cambiar(campo, e.target.value || null)} /></label>)}
      </fieldset>
      </div>
      <div className="columna-configuracion">
      <fieldset className="bloque-editorial campos-configuracion" disabled={ocupado}><legend>Configuración regional</legend>
        <div className="ancho-completo ayuda-configuracion"><Ayuda nombre="Ayuda de configuración regional"><p>La zona horaria oficial es America/Lima y se utiliza para los horarios editoriales. El idioma y el código de país identifican la configuración regional del portal. Ejemplo de código de país: PE.</p></Ayuda></div>
        <label className="campo-editorial ancho-completo">Zona horaria oficial<input readOnly value="America/Lima" /></label>
        <label className="campo-editorial">Idioma<select value={datos.idioma} onChange={e => cambiar('idioma', e.target.value)}><option value="es-PE">Español (Perú)</option><option value="es-ES">Español (España)</option><option value="en-US">English (US)</option></select></label>
        <label className="campo-editorial">País (código ISO)<input required pattern="[A-Z]{2}" maxLength={2} value={datos.pais} onChange={e => cambiar('pais', e.target.value.toUpperCase())} /></label>
      </fieldset>
      <fieldset className="bloque-editorial" disabled={ocupado}><legend>Publicidad</legend>
        <div className="ayuda-configuracion"><Ayuda nombre="Ayuda de la sugerencia publicitaria"><p>Activa esta opción para sugerir que se permita publicidad cuando existan indicios comprobables de ocultación. La lectura permanece disponible. Las campañas, ubicaciones y modalidades se administran en Administrar publicidad.</p></Ayuda></div>
        <label><input type="checkbox" checked={datos.sugerir_publicidad ?? false} onChange={e => cambiar('sugerir_publicidad', e.target.checked)} /> Sugerir permitir publicidad</label>
        <p>Solo se muestra una sugerencia ante indicios comprobables de ocultación. La lectura permanece disponible.</p>
      </fieldset>
      <fieldset className="bloque-editorial campos-configuracion textos-configuracion" disabled={ocupado}><legend>Redes sociales</legend>
        <div className="ayuda-configuracion"><Ayuda nombre="Ayuda de redes sociales"><p>Añade hasta 12 enlaces HTTPS. El nombre identifica la red y el icono seleccionado se muestra en el pie del portal. Con Sin icono se muestra el nombre. Edita cada fila y guarda la configuración para publicar los cambios.</p></Ayuda></div>
        {datos.enlaces_sociales.length === 0 && <p>No hay redes sociales configuradas.</p>}
        {datos.enlaces_sociales.map((red, i) => (
          <div className="fila-red-configuracion" key={i}>
            <div className="identidad-red">
              {red.icono && red.icono !== 'generico' && <IconoRed icono={red.icono} />}
              <div><strong>{red.titulo}</strong><small title={red.url}>{red.url}</small></div>
            </div>
            <div className="acciones-red">
              <button className="boton-secundario" type="button" aria-label={`Editar ${red.titulo}`} onClick={() => setEdicionRed({ indice: i, quitar: false, red })}>Editar</button>
              <button className="boton-secundario" type="button" aria-label={`Quitar ${red.titulo}`} onClick={() => setEdicionRed({ indice: i, quitar: true, red })}>Quitar</button>
            </div>
          </div>
        ))}
        <button className="boton-secundario" type="button" disabled={datos.enlaces_sociales.length >= 12}
          onClick={() => setEdicionRed({ indice: datos.enlaces_sociales.length, quitar: false, red: { titulo: '', url: '', icono: 'generico' } })}>Añadir red social</button>
      </fieldset>
      </div>
      <div className="bloque-editorial acciones-editoriales acciones-configuracion">
      <button className="boton-principal boton-editorial" type="submit" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar configuración"}</button>
      <button className="boton-secundario" type="button" disabled={ocupado} onClick={() => { setLogo(null); setFavicon(null); setImagenEditada({ Logo: true, Favicon: true }); setDatos({ ...inicial, nombre_portal: '', lema: null }); cambios?.(true); setEstado('Formulario limpiado. No se ha guardado.'); }}>Limpiar formulario</button>
      </div>
    </form>}
    {edicionImagen && datos && <DialogoImagenInstitucional
      tipo={edicionImagen}
      url={edicionImagen === "Logo" ? datos.logo_url : datos.favicon_url}
      archivo={edicionImagen === "Logo" ? logo : favicon}
      cerrar={() => setEdicionImagen(null)}
      confirmar={(url, archivo) => {
        if (edicionImagen === "Logo") {
          setLogo(archivo);
          cambiar('logo_url', url);
        } else {
          setFavicon(archivo);
          cambiar('favicon_url', url);
        }
        setImagenEditada(actual => ({ ...actual, [edicionImagen]: true }));
        setEdicionImagen(null);
      }}
    />}
    {edicionRed && datos && <DialogoRed edicion={edicionRed}
      nueva={edicionRed.indice === datos.enlaces_sociales.length}
      cerrar={() => setEdicionRed(null)}
      confirmar={red => {
        const enlaces = [...datos.enlaces_sociales];
        if (edicionRed.quitar) enlaces.splice(edicionRed.indice, 1);
        else enlaces[edicionRed.indice] = red;
        cambiar('enlaces_sociales', enlaces);
        setEdicionRed(null);
      }} />}
  </section>;
}

function DialogoRed({ edicion, nueva, confirmar, cerrar }: {
  edicion: EdicionRed; nueva: boolean;
  confirmar: (red: RedSocial) => void; cerrar: () => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  const [red, setRed] = useState(edicion.red);
  const [error, setError] = useState("");
  useEffect(() => {
    const nodo = dialogo.current;
    const previo = document.activeElement;
    nodo?.showModal();
    return () => {
      nodo?.close();
      if (previo instanceof HTMLElement && previo.isConnected) previo.focus();
    };
  }, []);
  function aplicar(e: FormEvent) {
    e.preventDefault();
    if (edicion.quitar) { confirmar(red); return; }
    try {
      const enlace = red.url.trim();
      const url = new URL(enlace);
      if (!red.titulo.trim() || /[\s\\\u0000-\u001f]/.test(enlace) || url.protocol !== 'https:' || url.username || url.password)
        throw new Error();
      confirmar({ titulo: red.titulo.trim(), url: enlace, icono: red.icono ?? 'generico' });
    } catch { setError('Indica un nombre y una URL HTTPS válida, sin credenciales.'); }
  }
  return <dialog ref={dialogo} className="dialogo-catalogo" aria-labelledby={titulo} onCancel={e => { e.preventDefault(); cerrar(); }}>
    <div className="encabezado-dialogo">
      <h2 id={titulo}>{edicion.quitar ? 'Quitar red social' : nueva ? 'Añadir red social' : 'Editar red social'}</h2>
      <button type="button" className="cerrar-dialogo" aria-label="Cerrar" onClick={cerrar}>×</button>
    </div>
    <form onSubmit={aplicar}>
      {edicion.quitar ? <p>¿Quieres quitar <strong>{edicion.red.titulo}</strong> del portal? El cambio se aplicará cuando guardes la configuración.</p> : <>
        <label className="campo-editorial">Nombre de red<input required maxLength={60} value={red.titulo} onChange={e => setRed({ ...red, titulo: e.target.value })} /></label>
        <label className="campo-editorial">URL de red<input type="url" required maxLength={2048} value={red.url} onChange={e => setRed({ ...red, url: e.target.value })} /></label>
        <label className="campo-editorial">Icono de red<select value={red.icono ?? 'generico'} onChange={e => setRed({ ...red, icono: e.target.value as IconoSocial })}>
          {iconosSociales.map(icono => <option key={icono} value={icono}>{etiquetasIcono[icono]}</option>)}
        </select></label>
        <div className="vista-red-configuracion" aria-label="Vista previa">{red.icono && red.icono !== 'generico' ? <IconoRed icono={red.icono} /> : red.titulo || 'Nombre de red'}</div>
        <small>Los cambios se publicarán al guardar la configuración.</small>
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="acciones-editoriales">
        <button className="boton-secundario" type="button" onClick={cerrar}>Cancelar</button>
        <button className={`boton-principal${edicion.quitar ? ' boton-peligro' : ''}`} type="submit">{edicion.quitar ? 'Confirmar retirada' : 'Aplicar cambios'}</button>
      </div>
    </form>
  </dialog>;
}

function errorConfiguracion(error: unknown) {
  const mensaje = mensajeError(error);
  if (mensaje.includes('Dimensiones o formato institucional incompatibles'))
    return 'Revisa las dimensiones y el formato de las imágenes institucionales. El logo admite 64–1600 px de ancho y 32–800 px de alto. El favicon debe ser PNG cuadrado de 32, 48 o 64 px.';
  if (mensaje.includes('El archivo supera el peso permitido') || mensaje.includes('La imagen supera el tamaño permitido'))
    return 'El archivo supera el peso permitido. El logo admite hasta 1 MB y el favicon hasta 100 KB.';
  if (mensaje.includes('El formato real no coincide o la imagen es animada'))
    return 'La imagen tiene un formato diferente del declarado o contiene animación. Selecciona una imagen estática válida.';
  if (mensaje.includes('con extensión y tipo coherentes'))
    return 'El formato declarado y la extensión deben coincidir. Selecciona JPG, JPEG, PNG o WebP para el logo, o PNG para el favicon.';
  if (mensaje.includes('La imagen está dañada o supera el límite de dimensiones'))
    return 'El servidor no pudo leer la imagen o detectó dimensiones incompatibles. Revisa los requisitos y selecciona una imagen válida.';
  if (mensaje.includes('No se confirmó la imagen institucional'))
    return 'El servicio de imágenes no confirmó la carga. Conserva los cambios y vuelve a intentar guardar.';
  if (mensaje.includes('La referencia institucional no está vigente') || mensaje.includes('La carga institucional caducó'))
    return 'La imagen configurada ya no está disponible o la carga caducó. Selecciona nuevamente el archivo o introduce una URL válida.';
  const campos: Record<string, string> = {
    nombre_portal: 'Nombre del portal', lema: 'Lema', correo_contacto: 'Correo de contacto',
    telefono_contacto: 'Teléfono de contacto', logo_url: 'URL del logo', favicon_url: 'URL del favicon',
    descripcion_institucional: 'Descripción institucional', politica_privacidad: 'Política de privacidad',
    terminos_condiciones: 'Términos y condiciones', idioma: 'Idioma', pais: 'País',
    zona_horaria: 'Zona horaria', enlaces_sociales: 'Redes sociales',
  };
  const maximo = mensaje.match(/^(\w+) must be shorter than or equal to (\d+) characters$/);
  if (maximo && campos[maximo[1]]) return `${campos[maximo[1]]} admite hasta ${maximo[2]} caracteres.`;
  if (mensaje.includes('correo_contacto must be an email')) return 'Indica una dirección de correo electrónico válida.';
  if (mensaje.includes('telefono_contacto must match')) return 'Revisa el teléfono. Utiliza números, espacios, paréntesis, guiones o el signo +.';
  return mensaje;
}

type DatosArchivo = {
  nombre: string; formato: string; peso: number;
  dimensiones?: string;
  estado: 'validando' | 'valido' | 'rechazado';
  error?: string;
};

function formatoReal(bytes: Uint8Array) {
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) return 'png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpeg';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'webp';
  return null;
}

function contieneAnimacion(bytes: Uint8Array, formato: string) {
  if (formato !== 'png' && formato !== 'webp') return false;
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const png = formato === 'png';
  for (let i = png ? 8 : 12; i + 8 <= bytes.length;) {
    const tipo = String.fromCharCode(...bytes.slice(png ? i + 4 : i, png ? i + 8 : i + 4));
    if (tipo === 'acTL' || tipo === 'ANIM' || tipo === 'ANMF') return true;
    const largo = vista.getUint32(png ? i : i + 4, !png);
    i += (png ? 12 : 8) + largo + (!png && largo % 2 ? 1 : 0);
  }
  return false;
}

function urlInstitucionalValida(url: string) {
  if (!url || /[\s\\\u0000-\u001f]/.test(url)) return false;
  if (/^\/(?!\/)/.test(url)) return true;
  try {
    const enlace = new URL(url);
    return enlace.protocol === "https:" && !!enlace.hostname && !enlace.username && !enlace.password;
  } catch { return false; }
}

function VistaImagenInstitucional({ tipo, url, archivo }: { tipo: TipoImagen; url: string | null; archivo: File | null }) {
  const [temporal, setTemporal] = useState<string | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  useEffect(() => {
    if (!archivo) { setTemporal(null); return; }
    const blob = URL.createObjectURL(archivo);
    setTemporal(blob);
    return () => URL.revokeObjectURL(blob);
  }, [archivo]);
  const src = temporal ?? (url && urlInstitucionalValida(url) ? url : null);
  return src && fallo !== src ? <img className="vista-marca" src={src} alt={`Vista previa de ${tipo.toLowerCase()}`} onError={() => setFallo(src)} />
    : <span className="imagen-institucional-vacia">{src ? "Imagen no disponible" : "Sin imagen"}</span>;
}

function FilaImagenInstitucional({ tipo, url, archivo, pendiente, editar }: {
  tipo: TipoImagen; url: string | null; archivo: File | null; pendiente: boolean; editar: () => void;
}) {
  return <div className="fila-imagen-institucional">
    <div className="miniatura-institucional"><VistaImagenInstitucional tipo={tipo} url={url} archivo={archivo} /></div>
    <div className="identidad-institucional">
      <strong>{tipo}</strong>
      <small>{pendiente ? "Pendiente de guardar" : url ? "Configurado" : "Sin configurar"}</small>
      {archivo && <small title={archivo.name}>{archivo.name}</small>}
    </div>
    <button type="button" className="boton-secundario" aria-label={`${url || archivo ? "Editar" : "Cargar"} ${tipo.toLowerCase()}`} onClick={editar}>{url || archivo ? "Editar" : "Cargar"}</button>
  </div>;
}

function DialogoImagenInstitucional({ tipo, url, archivo, confirmar, cerrar }: {
  tipo: TipoImagen; url: string | null; archivo: File | null;
  confirmar: (url: string | null, archivo: File | null) => void; cerrar: () => void;
}) {
  const interno = !!url?.startsWith('/api/publico/configuracion/imagenes/');
  const [modalidad, setModalidad] = useState<'archivo' | 'url'>(archivo || interno || !url ? 'archivo' : 'url');
  const [urlBorrador, setUrlBorrador] = useState(interno ? '' : url ?? '');
  const [archivoBorrador, setArchivoBorrador] = useState(archivo);
  const [bloqueado, setBloqueado] = useState(false);
  const [error, setError] = useState('');
  const dialogo = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  useEffect(() => {
    const nodo = dialogo.current;
    const previo = document.activeElement;
    nodo?.showModal();
    return () => {
      nodo?.close();
      if (previo instanceof HTMLElement && previo.isConnected) previo.focus();
    };
  }, []);
  function aplicar(e: FormEvent) {
    e.preventDefault();
    if (modalidad === 'archivo') {
      if (bloqueado || (!archivoBorrador && !url)) return;
      confirmar(url, archivoBorrador);
      return;
    }
    const enlace = urlBorrador.trim();
    if (enlace && !urlInstitucionalValida(enlace)) {
      setError('Indica una URL HTTPS sin credenciales o una ruta local absoluta válida.');
      return;
    }
    confirmar(enlace || null, null);
  }
  return <dialog ref={dialogo} className="dialogo-catalogo dialogo-imagen-institucional" aria-labelledby={titulo} onCancel={e => { e.preventDefault(); cerrar(); }}>
    <div className="encabezado-dialogo">
      <h2 id={titulo}>{url || archivo ? 'Editar' : 'Cargar'} {tipo.toLowerCase()}</h2>
      <button type="button" className="cerrar-dialogo" aria-label="Cerrar" onClick={cerrar}>×</button>
    </div>
    <form onSubmit={aplicar}>
      <fieldset className="modalidad-imagen-institucional">
        <legend>Origen de la imagen</legend>
        <label><input type="radio" name={titulo + '-modalidad'} checked={modalidad === 'archivo'} onChange={() => { setModalidad('archivo'); setError(''); }} /> Cargar archivo</label>
        <label><input type="radio" name={titulo + '-modalidad'} checked={modalidad === 'url'} onChange={() => { setModalidad('url'); setError(''); }} /> Usar URL</label>
      </fieldset>
      <div hidden={modalidad !== 'archivo'}>
        <ArchivoInstitucional tipo={tipo} url={url} archivo={archivoBorrador} bloquear={setBloqueado} cambiarArchivo={setArchivoBorrador} />
      </div>
      {modalidad === 'url' && <div className="campo-editorial">
        <label className="campo-editorial">URL HTTPS o ruta local<input value={urlBorrador} maxLength={2048} onChange={e => { setUrlBorrador(e.target.value); setError(''); }} /></label>
        <small>Deja el campo vacío si deseas quitar la imagen al guardar la configuración.</small>
        <div className="vista-url-institucional"><VistaImagenInstitucional tipo={tipo} url={urlBorrador.trim() || null} archivo={null} /></div>
      </div>}
      {error && <p role="alert" className="imagen-rechazada">{error}</p>}
      <small>Confirma para preparar el cambio. Se aplicará al guardar la configuración general.</small>
      <div className="acciones-editoriales">
        <button type="button" className="boton-secundario" onClick={cerrar}>Cancelar</button>
        <button type="submit" className="boton-principal" disabled={modalidad === 'archivo' && (bloqueado || (!archivoBorrador && !url))}>Confirmar</button>
      </div>
    </form>
  </dialog>;
}

function ArchivoInstitucional({ tipo, url, archivo, bloquear, cambiarArchivo }: {
  tipo: TipoImagen; url: string | null; archivo: File | null;
  bloquear: (valor: boolean) => void;
  cambiarArchivo: (f: File | null) => void;
}) {
  const [temporal, setTemporal] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  const [seleccion, setSeleccion] = useState<DatosArchivo | null>(null);
  const selector = useRef<HTMLInputElement>(null);
  const operacion = useRef(0);
  const requisitos = useId();
  const resultado = useId();
  const logo = tipo === 'Logo';
  useEffect(() => () => { operacion.current++; }, []);
  useEffect(() => {
    setFallo(false);
    if (!archivo) { setTemporal(null); return; }
    const blob = URL.createObjectURL(archivo); setTemporal(blob);
    return () => URL.revokeObjectURL(blob);
  }, [archivo, url]);

  function retirarSeleccion() {
    operacion.current++;
    setSeleccion(null);
    bloquear(false);
    cambiarArchivo(null);
    if (selector.current) selector.current.value = '';
  }
  async function comprobar(f: File) {
    const turno = ++operacion.current;
    const extension = f.name.match(/\.([a-z]+)$/i)?.[1].toLowerCase();
    const formato = extension === 'jpg' ? 'jpeg' : extension;
    const info: DatosArchivo = { nombre: f.name, formato: formato?.toUpperCase() ?? 'Desconocido', peso: f.size, estado: 'validando' };
    setSeleccion({ ...info });
    bloquear(true);
    cambiarArchivo(null);
    try {
      if (!f.size) throw new Error('El archivo está vacío.');
      const cabecera = new Uint8Array(await f.slice(0, 16).arrayBuffer());
      const real = formatoReal(cabecera);
      info.formato = real?.toUpperCase() ?? 'No reconocido';
      if (f.size > (logo ? 1_000_000 : 100_000)) throw new Error(`Peso superior al máximo permitido de ${logo ? '1 MB' : '100 KB'}.`);
      if (!real) throw new Error(`Formato no admitido o archivo dañado. Utiliza ${logo ? 'JPG, JPEG, PNG o WebP' : 'PNG'}.`);
      if (!logo && real !== 'png') throw new Error('El favicon debe tener formato PNG.');
      if (real !== formato || f.type !== 'image/' + real)
        throw new Error(`La imagen contiene un archivo ${real.toUpperCase()}, pero su extensión o tipo declarado no coincide.`);
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (contieneAnimacion(bytes, real)) throw new Error('Selecciona una imagen estática. No se admiten animaciones.');
      const mapa = await createImageBitmap(f, { imageOrientation: 'none' });
      const { width, height } = mapa;
      mapa.close();
      info.dimensiones = `${width} × ${height} px`;
      if (logo && (width < 64 || width > 1600 || height < 32 || height > 800))
        throw new Error('Dimensiones incompatibles. El logo requiere entre 64 y 1600 px de ancho y entre 32 y 800 px de alto.');
      if (!logo && (width !== height || ![32, 48, 64].includes(width)))
        throw new Error('Dimensiones incompatibles. El favicon debe medir 32 × 32, 48 × 48 o 64 × 64 px.');
      if (operacion.current !== turno) return;
      setSeleccion({ ...info, estado: 'valido' });
      cambiarArchivo(f);
      bloquear(false);
    } catch (e) {
      if (operacion.current !== turno) return;
      setSeleccion({ ...info, estado: 'rechazado', error: e instanceof Error && e.name === 'Error' ? e.message : 'No se pudo leer o decodificar la imagen. Comprueba que el archivo esté en buen estado.' });
    }
  }
  useEffect(() => {
    if (archivo) void comprobar(archivo);
    // La selección confirmada previamente solo se comprueba al abrir el modal.
  }, []);
  const segura = url && (/^\/(?!\/)/.test(url) || /^https:\/\//i.test(url));
  const src = temporal ?? (segura ? url : null);
  return <div className="campo-editorial ancho-completo">
    <div className="requisitos-imagen-configuracion" id={requisitos}>
      <strong>Requisitos del {tipo.toLowerCase()}</strong>
      <ul>
        <li>Formato: {logo ? 'PNG, JPG, JPEG o WebP' : 'PNG'}</li>
        <li>Dimensiones: {logo ? '64–1600 px de ancho y 32–800 px de alto' : '32 × 32, 48 × 48 o 64 × 64 px'}</li>
        <li>Peso máximo: {logo ? '1 MB (1.000.000 bytes)' : '100 KB (100.000 bytes)'}</li>
        <li>Imagen estática, sin animación.</li>
      </ul>
    </div>
    <label className="campo-editorial">Cargar {tipo.toLowerCase()}<input ref={selector} type="file" accept={logo ? ".jpg,.jpeg,.png,.webp" : ".png"} aria-describedby={seleccion ? `${requisitos} ${resultado}` : requisitos} aria-invalid={seleccion?.estado === 'rechazado' || undefined} onChange={e => {
      const f = e.target.files?.[0];
      if (f) void comprobar(f);
    }} /></label>
    {seleccion && <div className={`datos-imagen-configuracion ${seleccion.estado}`} id={resultado}>
      <dl><div><dt>Archivo</dt><dd>{seleccion.nombre}</dd></div><div><dt>Formato</dt><dd>{seleccion.formato}</dd></div><div><dt>Dimensiones</dt><dd>{seleccion.dimensiones ?? 'Sin comprobar'}</dd></div><div><dt>Peso</dt><dd>{new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(seleccion.peso / 1000)} KB ({seleccion.peso} bytes)</dd></div></dl>
      {seleccion.estado === 'validando' ? <p role="status">Comprobando imagen…</p> : seleccion.estado === 'valido' ? <p role="status" className="imagen-aprobada">✓ Requisitos comprobados. Lista para guardar.</p> : <p role="alert" className="imagen-rechazada">{seleccion.error}</p>}
      <button type="button" className="boton-secundario" onClick={retirarSeleccion}>Quitar archivo seleccionado</button>
    </div>}
    {src && !fallo ? <><small>{archivo ? 'Vista previa del archivo seleccionado' : 'Vista previa de la imagen configurada'}</small><img className="vista-marca" src={src} alt={`Vista previa de ${tipo.toLowerCase()}`} onError={() => setFallo(true)} /></> : <small>{fallo ? 'No se pudo mostrar la vista previa de la imagen.' : 'Sin imagen'}</small>}
  </div>;
}
