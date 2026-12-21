/* Solo lectura: rechaza bases remotas. Ejecutar después de compilar la API. */
const { resolve } = require('node:path');
const { mkdirSync, writeFileSync } = require('node:fs');
require('dotenv').config({
  path: resolve(__dirname, '../../../.env'),
  quiet: true,
});
async function ejecutar() {
  const url = new URL(process.env.DATABASE_URL || '');
  if (!['127.0.0.1', 'localhost', '::1'].includes(url.hostname))
    throw new Error('Inventario bloqueado: solo se permite una base local.');
  const destino = process.argv[2];
  if (!destino) throw new Error('Indica la ruta local de salida JSON.');
  const { PrismaService } = require('../dist/base-datos/prisma.service.js');
  const prisma = new PrismaService();
  try {
    const filas =
      await prisma.$queryRaw`SELECT u.id_recurso_multimedia AS id_recurso, r.ancho_px, r.alto_px, v.id_version_noticia AS id_version, v.numero AS numero_version, v.titulo, v.estado_trabajo, n.id_noticia, n.slug, n.estado_publicacion, (n.id_version_publica = v.id_version_noticia) AS es_version_publica FROM uso_recurso_version u JOIN recurso_multimedia r ON r.id_recurso_multimedia=u.id_recurso_multimedia JOIN version_noticia v ON v.id_version_noticia=u.id_version_noticia JOIN noticia n ON n.id_noticia=v.id_noticia WHERE u.funcion='portada' AND r.tipo='imagen' AND (r.ancho_px IS NULL OR r.alto_px IS NULL OR r.ancho_px<1280 OR r.alto_px<720 OR r.ancho_px::bigint*9<>r.alto_px::bigint*16) ORDER BY n.slug,v.numero`;
    const [legado] =
      await prisma.$queryRaw`SELECT count(*)::int AS cantidad FROM recurso_multimedia r WHERE tipo='imagen' AND proveedor='cloudinary' AND COALESCE(to_jsonb(r)->>'entrega_proveedor','upload')='upload'`.catch(
        () => [{ cantidad: null }],
      );
    const informe = {
      generado_en: new Date().toISOString(),
      origen: 'base local; solo lectura',
      total: filas.length,
      versiones_publicas_incompatibles: filas.filter(
        (f) => f.es_version_publica && f.estado_publicacion === 'publicada',
      ).length,
      imagenes_entrega_publica_heredada: legado.cantidad,
      portadas: filas,
    };
    mkdirSync(require('node:path').dirname(resolve(destino)), {
      recursive: true,
    });
    writeFileSync(resolve(destino), JSON.stringify(informe, null, 2));
    console.log(
      `Inventario local generado: ${filas.length} portadas incompatibles. No se modificaron datos ni Cloudinary.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}
ejecutar().catch(() => {
  console.error(
    'No se pudo generar el inventario local. Verifica conexión, compilación y ruta de salida; no se imprimen credenciales.',
  );
  process.exitCode = 1;
});
