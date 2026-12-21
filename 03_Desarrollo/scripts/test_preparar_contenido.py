import contextlib
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from runpy import run_path
from xml.sax.saxutils import escape

extractor = run_path(str(Path(__file__).with_name('preparar-contenido.py')))
W, preparar = extractor['W'], extractor['preparar']


def docx(*parrafos):
    salida = io.BytesIO()
    cuerpo = ''.join(
        '<w:p><w:pPr>' + (f'<w:pStyle w:val="{estilo}"/>' if estilo else '') +
        (f'<w:jc w:val="{alineacion}"/>' if alineacion else '') +
        f'</w:pPr><w:r><w:t>{escape(texto)}</w:t></w:r></w:p>'
        for texto, estilo, alineacion in parrafos
    )
    with zipfile.ZipFile(salida, 'w') as archivo:
        archivo.writestr('word/document.xml', f'<w:document xmlns:w="{W["w"]}"><w:body>{cuerpo}</w:body></w:document>')
    return salida.getvalue()


def texto(valor):
    return valor, None, None


class ExtraccionEditorial(unittest.TestCase):
    def extraer(self, *parrafos):
        with tempfile.TemporaryDirectory() as directorio:
            entrada = Path(directorio) / 'entrada.zip'
            salida = Path(directorio) / 'privado'
            with zipfile.ZipFile(entrada, 'w') as archivo:
                archivo.writestr('Política/Economía/ejemplo.docx', docx(*parrafos))
            with contextlib.redirect_stdout(io.StringIO()):
                preparar(entrada, salida)
            manifiesto = json.loads((salida / 'manifiesto.json').read_text(encoding='utf-8'))
            original = json.loads((salida / 'documentos.json').read_text(encoding='utf-8'))
            return manifiesto['articulos'][0], original[0]['parrafos']

    def test_con_antetitulo_y_titular_centrado(self):
        articulo, _ = self.extraer(
            texto('Agenda cultural'), ('ABRE EL FESTIVAL', None, 'center'),
            texto('Por: Autora sintética'), texto('La primera actividad abrió a las ocho.'),
            texto('FUENTES CONSULTADAS'), texto('Boletín institucional'), texto('https://ejemplo.invalid/fuente'),
        )
        self.assertEqual(articulo['tipo'], 'articulo')
        self.assertEqual(articulo['antetitulo'], 'Agenda cultural')
        self.assertEqual(articulo['titulo'], 'ABRE EL FESTIVAL')
        self.assertEqual(articulo['parrafos'], ['La primera actividad abrió a las ocho.'])
        self.assertEqual(articulo['autores'], ['Autora sintética'])
        self.assertEqual(articulo['fuentes'], ['Boletín institucional', 'https://ejemplo.invalid/fuente'])

    def test_sin_antetitulo_con_inicio_narrativo_y_fuente_en_linea(self):
        articulo, _ = self.extraer(
            ('Abre el festival', 'Title', None), texto('Fuentes cercanas confirmaron la fecha.'),
            texto('La programación continúa el sábado.'), texto('Redactado por: Autor sintético'),
            texto('Referencias: Agenda del festival'), texto('https://ejemplo.invalid/agenda'),
        )
        self.assertEqual(articulo['tipo'], 'articulo')
        self.assertIsNone(articulo['antetitulo'])
        self.assertEqual(articulo['parrafos'][0], 'Fuentes cercanas confirmaron la fecha.')
        self.assertEqual(len(articulo['parrafos']), 2)
        self.assertEqual(articulo['fuentes'][0], 'Agenda del festival')

    def test_no_importa_dos_titulos_posibles_y_conserva_el_original(self):
        articulo, original = self.extraer(
            ('UN PRIMER TÍTULO', 'Title', None), ('OTRO TÍTULO', 'Title', None),
            texto('Por: Autora sintética'), texto('El relato comienza aquí.'),
        )
        self.assertEqual(articulo['tipo'], 'articulo_pendiente')
        self.assertTrue(articulo['estructura_pendiente'])
        self.assertEqual(original[:2], ['UN PRIMER TÍTULO', 'OTRO TÍTULO'])

    def test_cuerpo_explicito_antes_del_titulo_no_se_convierte_en_antetitulo(self):
        articulo, _ = self.extraer(
            ('PRIMER PÁRRAFO BREVE', 'BodyText', 'center'),
            ('Título explícito', 'Title', None), texto('Por: Autora sintética'),
            texto('El relato continúa aquí.'),
        )
        self.assertEqual(articulo['tipo'], 'articulo_pendiente')
        self.assertEqual(articulo['titulo'], 'Título explícito')
        self.assertIsNone(articulo['antetitulo'])
        self.assertEqual(articulo['parrafos'], ['PRIMER PÁRRAFO BREVE', 'El relato continúa aquí.'])
        self.assertTrue(any('estilo de cuerpo' in problema for problema in articulo['estructura_pendiente']))

    def test_no_importa_una_firma_dentro_de_las_fuentes(self):
        articulo, _ = self.extraer(
            texto('Crónica de una jornada'), texto('La visita se realizó el lunes.'),
            texto('Fuentes de información'), texto('Por: Firma ambigua'),
        )
        self.assertEqual(articulo['tipo'], 'articulo_pendiente')
        self.assertTrue(any('firma' in problema for problema in articulo['estructura_pendiente']))
