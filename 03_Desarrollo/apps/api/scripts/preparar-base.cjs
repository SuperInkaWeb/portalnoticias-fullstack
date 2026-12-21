const { spawnSync } = require('node:child_process');
const { dirname, resolve } = require('node:path');
const {
  conexionLocal,
  conexionNeon,
  validarRama,
} = require('./destino-postgres.cjs');

function main() {
  const [modo, confirmacion, ...otros] = process.argv.slice(2);
  if (
    !['--local', '--remoto'].includes(modo) ||
    confirmacion !== '--confirmar' ||
    otros.length
  )
    throw new Error('Indica --local o --remoto y --confirmar.');
  const remoto = modo === '--remoto';
  if (!remoto)
    require('dotenv').config({
      path: resolve(__dirname, '../../../.env'),
      quiet: true,
    });
  if (remoto && process.env.RENDER)
    validarRama(process.env.APP_ENV, process.env.RENDER_GIT_BRANCH);
  if (remoto && process.env.GITHUB_ACTIONS)
    validarRama(process.env.APP_ENV, process.env.GITHUB_REF_NAME);
  const directa = remoto
    ? conexionNeon(process.env.DATABASE_DIRECT_URL, process.env)
    : conexionLocal(
        process.env.DATABASE_DIRECT_URL || process.env.DATABASE_URL,
      );
  const urlPrisma = new URL(directa);
  if (remoto) {
    // El motor de migraciones usa los parámetros TLS de Prisma, no los del adaptador pg.
    urlPrisma.searchParams.set('sslmode', 'require');
    urlPrisma.searchParams.set('sslaccept', 'strict');
    urlPrisma.searchParams.delete('channel_binding');
  }
  const cli = resolve(
    dirname(require.resolve('prisma/package.json')),
    'build/index.js',
  );
  const opciones = {
    cwd: resolve(__dirname, '..'),
    stdio: 'inherit',
    env: { ...process.env, DATABASE_DIRECT_URL: urlPrisma.href },
  };
  for (const argumentos of [
    ['migrate', 'deploy'],
    ['db', 'execute', '--file', 'prisma/carga_datos_iniciales.sql'],
  ]) {
    const resultado = spawnSync(
      process.execPath,
      [cli, ...argumentos],
      opciones,
    );
    if (resultado.error || resultado.status !== 0)
      throw new Error(
        'Falló la preparación de PostgreSQL. El procedimiento debe detenerse.',
      );
  }
}

try {
  main();
} catch {
  console.error(
    'Preparación abortada. Revisa destino, TLS o el último paso de Prisma.',
  );
  process.exitCode = 1;
}
