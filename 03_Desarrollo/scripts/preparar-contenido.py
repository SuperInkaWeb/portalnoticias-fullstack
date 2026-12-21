"""Extrae OOXML local sin ejecutar macros, abrir URLs ni transformar imágenes.
Uso: python scripts/preparar-contenido.py ARCHIVO.zip DIRECTORIO_PRIVADO
Requiere Pillow para verificar imágenes. El destino debe quedar fuera de Git.
"""
import argparse
import hashlib
import io
import json
import re
import subprocess
import unicodedata
import zipfile
from datetime import datetime, timedelta
from pathlib import Path
from xml.etree import ElementTree as ET
from PIL import Image

W = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
S = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}

def normalizar(texto):
    return ''.join(c for c in unicodedata.normalize('NFD', texto.casefold()) if unicodedata.category(c) != 'Mn').strip()

def guardar(destino, valor):
    destino.write_text(json.dumps(valor, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

AUTORIA = re.compile(r'^(?:por|redactado por|autores?|autoría)\s*:\s*(.+)$', re.I)
FUENTES = re.compile(
    r'^(?:fuentes?(?: consultadas?| de información)?|referencias?(?: bibliográficas?)?|bibliografía)'
    r'(?:\s*:\s*(.*))?$', re.I
)
URL = re.compile(r'https?://\S+', re.I)

def parrafos_word(raiz):
    atributo = '{' + W['w'] + '}val'
    parrafos = []
    for p in raiz.findall('.//w:body//w:p', W):
        texto = ''.join(t.text or '' for t in p.findall('.//w:t', W))
        if not texto.strip():
            continue
        estilo = p.find('w:pPr/w:pStyle', W)
        alineacion = p.find('w:pPr/w:jc', W)
        parrafos.append((texto, normalizar(estilo.get(atributo, '')) if estilo is not None else '',
                         alineacion is not None and alineacion.get(atributo) == 'center'))
    return parrafos

def extraer_articulo(parrafos, enlaces):
    def linea_breve(texto):
        return 0 < len(texto) <= 140 and not texto.endswith(('.', ';', ':')) and not (
            AUTORIA.fullmatch(texto) or FUENTES.fullmatch(texto) or URL.fullmatch(texto)
        )

    def antetitulo(p):
        return not estilo_cuerpo(p) and (
            p[1] in {'subtitle', 'subtitulo', 'antetitulo'} or bool(re.match(r'^Antetítulo\s*:', p[0], re.I))
        )

    def estilo_cuerpo(p):
        estilo = re.sub(r'[\s_-]', '', p[1])
        return bool(re.fullmatch(r'(?:normal|bodytext|cuerpo|cuerpodetexto|textocuerpo|body)\d*', estilo))

    encabezado = [(i, p) for i, p in enumerate(parrafos[:2])
                  if linea_breve(p[0].strip()) and not antetitulo(p) and not estilo_cuerpo(p)]
    estilos_titulo = [i for i, (_, estilo, _) in encabezado if estilo in {'title', 'titulo', 'heading1', 'titulo1'}]
    marcados = estilos_titulo or [i for i, (texto, _, centrado) in encabezado if centrado and texto.isupper()]
    candidatos = marcados or [i for i, (texto, _, _) in encabezado if texto.isupper()]
    if not candidatos and len(encabezado) == 1 and encabezado[0][0] == 0:
        candidatos = [0]
    titulo = parrafos[candidatos[0]][0].strip() if len(candidatos) == 1 else ''
    errores = []
    if not titulo:
        errores.append('Título ambiguo o sin una separación reconocible del cuerpo.')
    indice = candidatos[0] if titulo else -1
    previo = parrafos[0][0].strip() if indice == 1 else None
    cuerpo_previo = indice == 1 and estilo_cuerpo(parrafos[0])
    if cuerpo_previo:
        errores.append('Un párrafo con estilo de cuerpo aparece antes del título.')
        previo = None
    if previo and not (antetitulo(parrafos[0]) or (indice in marcados and linea_breve(previo))):
        errores.append('El párrafo anterior al título no se puede identificar como antetítulo.')
    if previo:
        previo = re.sub(r'^Antetítulo\s*:\s*', '', previo, flags=re.I)

    cuerpo = [parrafos[0][0]] if cuerpo_previo else []
    autores, fuentes = [], []
    en_fuentes = False
    for original, _, _ in parrafos[indice + 1:]:
        texto = original.strip()
        if marca := FUENTES.fullmatch(texto):
            if not cuerpo or en_fuentes:
                errores.append('El bloque de fuentes aparece antes del cuerpo o está repetido.')
            en_fuentes = True
            if marca[1]:
                fuentes.append(marca[1])
        elif firma := AUTORIA.fullmatch(texto):
            if en_fuentes:
                errores.append('Se encontró una firma dentro del bloque de fuentes.')
            autores.append(firma[1].strip())
        elif en_fuentes or URL.fullmatch(texto):
            fuentes.append(original)
        else:
            cuerpo.append(original)
    if not cuerpo:
        errores.append('No se identificó el cuerpo del artículo.')
    if not autores:
        errores.append('Autoría no identificada.')
    return {
        # El cargador existente solo admite el tipo artículo.
        'tipo': 'articulo_pendiente' if errores else 'articulo',
        'titulo': titulo, 'antetitulo': previo, 'parrafos': cuerpo,
        'autores': list(dict.fromkeys(autores)),
        'fuentes': list(dict.fromkeys(fuentes + enlaces)),
        'estructura_pendiente': errores,
    }

def revisar_imagen(datos, nombre, salida):
    sha = hashlib.sha256(datos).hexdigest()
    ruta = salida / 'imagenes' / (sha + Path(nombre).suffix.lower())
    ruta.write_bytes(datos)
    resultado = {'sha256': sha, 'archivo': str(ruta), 'bytes': len(datos), 'origen': nombre}
    try:
        with Image.open(io.BytesIO(datos)) as imagen:
            ancho, alto = imagen.size
            formato = imagen.format
            imagen.verify()
        resultado.update(ancho=ancho, alto=alto, formato=formato,
                         biblioteca_compatible=formato in ('JPEG', 'PNG', 'WEBP') and len(datos) <= 2_000_000 and min(ancho, alto) >= 600,
                         portada_compatible=formato in ('JPEG', 'PNG', 'WEBP') and len(datos) <= 2_000_000 and ancho >= 1280 and alto >= 720 and ancho * 9 == alto * 16)
    except Exception as error:
        resultado.update(biblioteca_compatible=False, portada_compatible=False, error=type(error).__name__)
    return resultado

def extraer_excel(datos, origen):
    with zipfile.ZipFile(io.BytesIO(datos)) as libro:
        compartidos = []
        if 'xl/sharedStrings.xml' in libro.namelist():
            compartidos = [''.join(n.itertext()) for n in ET.fromstring(libro.read('xl/sharedStrings.xml')).findall('s:si', S)]
        estilos = []
        personalizados = {}
        if 'xl/styles.xml' in libro.namelist():
            raiz = ET.fromstring(libro.read('xl/styles.xml'))
            personalizados = {int(n.attrib['numFmtId']): n.attrib['formatCode'] for n in raiz.findall('s:numFmts/s:numFmt', S)}
            estilos = [int(n.attrib.get('numFmtId', 0)) for n in raiz.findall('s:cellXfs/s:xf', S)]
        propiedades = ET.fromstring(libro.read('xl/workbook.xml')).find('s:workbookPr', S)
        base = datetime(1904, 1, 1) if propiedades is not None and propiedades.attrib.get('date1904') in ('1', 'true') else datetime(1899, 12, 30)
        hojas = []
        for nombre in sorted(libro.namelist()):
            if not re.fullmatch(r'xl/worksheets/sheet\d+\.xml', nombre):
                continue
            filas = []
            for fila in ET.fromstring(libro.read(nombre)).findall('.//s:row', S):
                celdas = []
                for celda in fila.findall('s:c', S):
                    valor = celda.findtext('s:v', '', S)
                    tipo = celda.attrib.get('t')
                    if tipo == 's': valor = compartidos[int(valor)]
                    elif tipo == 'inlineStr': valor = ''.join(celda.find('s:is', S).itertext())
                    item = {'celda': celda.attrib['r'], 'valor': valor}
                    estilo = int(celda.attrib.get('s', 0))
                    formato = estilos[estilo] if estilo < len(estilos) else 0
                    if tipo not in ('s', 'inlineStr') and valor and (14 <= formato <= 22 or re.search(r'[dy]', personalizados.get(formato, ''), re.I)):
                        try: item['fecha_iso'] = (base + timedelta(days=float(valor))).isoformat()
                        except ValueError: pass
                    celdas.append(item)
                if celdas: filas.append(celdas)
            hojas.append({'hoja': nombre, 'filas': filas})
        return {'origen': origen, 'hojas': hojas}

def preparar(archivo, salida):
    salida.mkdir(parents=True, exist_ok=True)
    git = subprocess.run(['git', '-C', str(salida), 'rev-parse', '--show-toplevel'], capture_output=True, text=True)
    if git.returncode == 0 and subprocess.run(['git', '-C', git.stdout.strip(), 'check-ignore', '-q', str(salida)], capture_output=True).returncode != 0:
        raise ValueError('El destino privado debe estar fuera de Git o explícitamente ignorado.')
    for carpeta in ('originales', 'imagenes'): (salida / carpeta).mkdir(exist_ok=True)
    documentos, cronogramas, articulos, propuestas, errores = [], [], [], [], []
    secciones = {normalizar(s): s for s in ['Arte, diseño y moda', 'Cultura pop y entretenimiento', 'Criminalística y ciencias forenses', 'Política']}
    with zipfile.ZipFile(archivo) as paquete:
        for entrada in paquete.infolist():
            if entrada.is_dir(): continue
            # No extractall: los nombres del ZIP nunca controlan rutas de escritura.
            datos = paquete.read(entrada)
            sha = hashlib.sha256(datos).hexdigest()
            extension = Path(entrada.filename).suffix.lower()
            if extension not in ('.docx', '.xlsx'):
                errores.append({'origen': entrada.filename, 'pendiente': 'Tipo no procesado; conservado en ZIP original.'})
                continue
            (salida / 'originales' / (sha + extension)).write_bytes(datos)
            if extension == '.xlsx':
                cronogramas.append(extraer_excel(datos, entrada.filename)); continue
            with zipfile.ZipFile(io.BytesIO(datos)) as doc:
                raiz = ET.fromstring(doc.read('word/document.xml'))
                estructura = parrafos_word(raiz)
                parrafos = [p[0] for p in estructura]
                enlaces = []
                if 'word/_rels/document.xml.rels' in doc.namelist():
                    enlaces = [r.attrib['Target'] for r in ET.fromstring(doc.read('word/_rels/document.xml.rels')) if r.attrib.get('TargetMode') == 'External']
                imagenes = [revisar_imagen(doc.read(n), n, salida) for n in doc.namelist() if n.startswith('word/media/')]
                metadatos = {}
                if 'docProps/core.xml' in doc.namelist():
                    metadatos = {n.tag.rsplit('}', 1)[-1]: n.text for n in ET.fromstring(doc.read('docProps/core.xml'))}
            documento = {'ruta': entrada.filename, 'sha256': sha, 'parrafos': parrafos, 'enlaces': enlaces, 'metadatos': metadatos, 'imagenes': imagenes}
            documentos.append(documento)
            if 'propuestas' in normalizar(entrada.filename):
                propuestas.append({'ruta': entrada.filename, 'sha256': sha, 'tipo': 'propuestas', 'parrafos': parrafos}); continue
            partes = entrada.filename.split('/')
            seccion = next((secciones[normalizar(p)] for p in partes if normalizar(p) in secciones), None)
            categoria = partes[-2].strip() if len(partes) > 1 else None
            if normalizar(categoria or '') == 'tendencias musicales': categoria = 'Tendencias musicales o últimos hits'
            contenido = extraer_articulo(estructura, enlaces)
            palabras = sum(len(p.split()) for p in contenido['parrafos'])
            pendientes = ['Faltan resumen breve explícito e imagen de portada.', 'Asignar Editor autorizado; la firma no autoriza una cuenta.', 'Revisión editorial y verificación de fuentes pendientes.']
            if palabras < 500: pendientes.append('Cuerpo extraído inferior a 500 palabras: revisar integridad editorial sin completarlo automáticamente.')
            pendientes.extend(contenido['estructura_pendiente'])
            if not seccion: pendientes.append('Sección sin correspondencia con el catálogo.')
            articulos.append({**contenido, 'sha256': sha, 'ruta': entrada.filename, 'seccion': seccion, 'categoria': categoria, 'palabras_cuerpo_aproximadas': palabras, 'imagenes': imagenes, 'pendientes': pendientes})
    manifiesto = {'version': 1, 'zip_sha256': hashlib.sha256(Path(archivo).read_bytes()).hexdigest(), 'articulos': articulos, 'propuestas': propuestas, 'usuarios_autorizados': [], 'equipos_autorizados': [], 'pendientes': ['No se aportaron identidades OIDC, correos de usuarios ni asignaciones de equipos autorizados.', 'El cronograma es referencia; no habilita publicación ni programación automática.']}
    guardar(salida / 'documentos.json', documentos)
    guardar(salida / 'cronogramas.json', cronogramas)
    guardar(salida / 'manifiesto.json', manifiesto)
    guardar(salida / 'errores.json', errores)
    lineas = ['# Inventario privado de carga', '', f'{len(articulos)} artículos; {len(propuestas)} documento(s) de propuestas; {len(cronogramas)} cronograma(s).', '', '| Artículo | Sección / categoría | Palabras aproximadas del cuerpo | Imágenes |', '|---|---|---:|---:|']
    lineas += [f"| {(a['titulo'] or a['ruta']).replace('|', '/')}{' (revisión pendiente)' if a['estructura_pendiente'] else ''} | {a['seccion']} / {a['categoria']} | {a['palabras_cuerpo_aproximadas']} | {len(a['imagenes'])} |" for a in articulos]
    lineas += ['', '## Pendientes', *('- ' + p for p in manifiesto['pendientes']), '- Ningún artículo tiene portada; no se descargaron fuentes ni se asignaron imágenes de propuestas a noticias.', '- La carga conserva borradores y respeta el máximo existente de cinco por Editor.', '- Cronograma y propuestas se conservan separados; no son artículos aprobados.', '- Los originales y las imágenes permanecen sin modificar en este directorio privado.']
    (salida / 'INVENTARIO.md').write_text('\n'.join(lineas) + '\n', encoding='utf-8')
    print(json.dumps({'articulos': len(articulos), 'propuestas': len(propuestas), 'cronogramas': len(cronogramas), 'imagenes': sum(len(d['imagenes']) for d in documentos), 'errores': len(errores), 'inventario': str(salida / 'INVENTARIO.md')}, ensure_ascii=False))

if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('archivo', type=Path)
    cli.add_argument('salida', type=Path)
    args = cli.parse_args()
    preparar(args.archivo, args.salida.resolve())
