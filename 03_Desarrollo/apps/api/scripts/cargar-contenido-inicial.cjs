// Carga exclusivamente local y explícita. No publica, sube archivos ni crea usuarios.
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { isAbsolute, resolve } = require('node:path');
const normalizar = texto => texto.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const escapar = texto => texto.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function idFuente(sha) {
  const hex = createHash('sha256').update('superinka-carga-v1:' + sha).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function cargarContenido(prisma, manifiesto, editor, aplicar = false) {
  if (manifiesto.version !== 1 || !Array.isArray(manifiesto.articulos)) throw new Error('Manifiesto no compatible.');
  const resultado = { insertadas: 0, existentes: 0, preparadas: manifiesto.articulos.length, pendientes: [] };
  for (const articulo of manifiesto.articulos) {
    const pendiente = motivo => resultado.pendientes.push({ origen: articulo.ruta, motivo });
    if (articulo.tipo !== 'articulo' || !/^[a-f0-9]{64}$/.test(articulo.sha256) || typeof articulo.titulo !== 'string' || !articulo.titulo.trim() || articulo.titulo.length > 140 || !Array.isArray(articulo.parrafos) || !articulo.parrafos.every(p => typeof p === 'string') || !Array.isArray(articulo.autores) || articulo.autores.length < 1 || articulo.autores.length > 3 || !articulo.autores.every(a => typeof a === 'string' && !!a.trim())) {
      pendiente('Documento incompleto o no compatible; no se modifica el original.'); continue;
    }
    if (!editor) { pendiente('Falta identificar un Editor autorizado.'); continue; }
    const id = idFuente(articulo.sha256);
    await prisma.$transaction(async tx => {
      // Comparte con NoticiasService el bloqueo del Editor y del generador de slugs.
      await tx.$queryRaw`SELECT id_usuario FROM usuario WHERE id_usuario = ${editor}::uuid FOR UPDATE`;
      const usuario = await tx.usuario.findFirst({
        where: { id_usuario: editor, activo: true, rol: { codigo: 'editor' }, identidades: { some: { activa: true } } },
        select: { id_usuario: true },
      });
      if (!usuario) { pendiente('El Editor indicado debe estar activo, tener el rol Editor y una identidad de acceso activa.'); return; }
      const existente = await tx.noticia.findUnique({ where: { id_noticia: id } });
      if (existente) {
        const registro = await tx.eventoHistorial.findFirst({ where: { id_noticia: id, accion: 'carga_inicial_importada', detalle: { path: ['origen_sha256'], equals: articulo.sha256 } } });
        if (!registro) throw new Error('Identificador ocupado sin procedencia de carga; se detiene para proteger los datos.');
        resultado.existentes++; return;
      }
      const categorias = await tx.categoria.findMany({ where: { activo: true, seccion: { activo: true } }, include: { seccion: true } });
      const categoria = categorias.find(c => normalizar(c.nombre_categoria) === normalizar(articulo.categoria || '') && normalizar(c.seccion.nombre_seccion) === normalizar(articulo.seccion || ''));
      if (!categoria) { pendiente('Clasificación no encontrada en los catálogos activos.'); return; }
      const [conteo] = await tx.$queryRaw`SELECT count(*)::int AS total FROM noticia n JOIN LATERAL (SELECT estado_trabajo FROM version_noticia WHERE id_noticia = n.id_noticia ORDER BY numero DESC LIMIT 1) v ON true WHERE n.id_usuario_editor = ${editor}::uuid AND n.enviada_papelera_en IS NULL AND v.estado_trabajo IN ('borrador', 'devuelta')`;
      if (conteo.total >= 5) { pendiente('Límite existente de cinco borradores activos por Editor.'); return; }
      if (!aplicar) { pendiente('Preparado; falta ejecución explícita con --aplicar.'); return; }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(1110, 1)`;
      const slug = normalizar(articulo.titulo).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + '-' + articulo.sha256.slice(0, 12);
      if (await tx.redireccionNoticia.findUnique({ where: { slug_anterior: slug } })) { pendiente('Slug reservado por una redirección; requiere revisión.'); return; }
      const { sanearCuerpo } = require('../dist/noticias/contenido-html.js');
      const noticia = await tx.noticia.create({ data: {
        id_noticia: id, id_usuario_editor: editor, slug,
        versiones: { create: { numero: 1, titulo: articulo.titulo, antetitulo: articulo.antetitulo || null,
          formato: 'nota', cuerpo_html: sanearCuerpo(articulo.parrafos.map(p => '<p>' + escapar(p) + '</p>').join('')),
          fuentes: Array.isArray(articulo.fuentes) ? articulo.fuentes.join('\n') : null,
          id_seccion: categoria.id_seccion, id_categoria: categoria.id_categoria,
        } },
      }, include: { versiones: true } });
      for (const [i, nombre] of [...new Set(articulo.autores)].entries()) {
        let firma = await tx.firmaEditorial.findFirst({ where: { nombre_publico_firma: nombre, activo: true }, orderBy: { id_firma_editorial: 'asc' } });
        if (!firma) firma = await tx.firmaEditorial.create({ data: { nombre_publico_firma: nombre } });
        await tx.versionAutor.create({ data: { id_version_noticia: noticia.versiones[0].id_version_noticia, id_firma_editorial: firma.id_firma_editorial, posicion: i + 1, nombre_publico_autor: nombre } });
      }
      await tx.eventoHistorial.create({ data: { id_noticia: id, id_version_noticia: noticia.versiones[0].id_version_noticia, origen: 'sistema', accion: 'carga_inicial_importada', detalle: { origen_sha256: articulo.sha256, ruta_origen: articulo.ruta, zip_sha256: manifiesto.zip_sha256 || null, editor_asignado: editor } } });
      resultado.insertadas++;
    });
  }
  return resultado;
}
async function main() {
  const archivo = process.argv[2];
  if (!archivo || !isAbsolute(archivo)) throw new Error('Indica la ruta absoluta del manifiesto privado.');
  const indice = process.argv.indexOf('--editor');
  const editor = indice >= 0 ? process.argv[indice + 1] : undefined;
  if (editor && !/^[a-f0-9-]{36}$/i.test(editor)) throw new Error('Editor no válido.');
  const { PrismaService } = require('../dist/base-datos/prisma.service.js');
  const url = new URL(process.env.DATABASE_URL || '');
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw new Error('Solo se permite PostgreSQL local.');
  const prisma = new PrismaService();
  try {
    const resultado = await cargarContenido(prisma, JSON.parse(readFileSync(archivo, 'utf8').replace(/^\uFEFF/, '')), editor, process.argv.includes('--aplicar'));
    const rutaInforme = resolve(archivo, '..', 'resultado-carga.json');
    writeFileSync(rutaInforme, JSON.stringify(resultado, null, 2) + '\n');
    console.log(JSON.stringify({ insertadas: resultado.insertadas, existentes: resultado.existentes, preparadas: resultado.preparadas, pendientes: resultado.pendientes.length, informe: rutaInforme }));
  } finally { await prisma.$disconnect(); }
}
module.exports = { cargarContenido, idFuente };
if (require.main === module) main().catch(() => { console.error('Carga detenida; no se exponen detalles de conexión. Revisa el manifiesto y PostgreSQL local.'); process.exitCode = 1; });
