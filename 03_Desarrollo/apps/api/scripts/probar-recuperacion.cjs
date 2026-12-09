const { spawnSync } = require('node:child_process');
const { randomUUID, randomBytes } = require('node:crypto');
const path = require('node:path');
const { mkdirSync } = require('node:fs');
const { createServer } = require('node:net');
const api = path.resolve(__dirname, '..');
const raiz = path.resolve(api, '../../..');
const nombre = 'portal-pruebas-caida-' + randomUUID();
const etiqueta = 'portal-noticias.prueba-recuperacion';
const entorno = {
  ...process.env,
  POSTGRES_PASSWORD: randomBytes(24).toString('hex'),
};
let creado = false;

function ejecutar(comando, args, capturar = false) {
  const r = spawnSync(comando, args, {
    cwd: api,
    env: entorno,
    encoding: 'utf8',
    stdio: capturar ? 'pipe' : 'inherit',
    timeout: 300000,
  });
  if (r.error || r.status !== 0)
    throw new Error('No se pudo completar: ' + comando + ' ' + args[0]);
  return r.stdout?.trim();
}
const pausa = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function puertoDisponible() {
  const servidor = createServer();
  await new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(0, '127.0.0.1', resolve);
  });
  const puerto = servidor.address().port;
  await new Promise((resolve, reject) =>
    servidor.close((error) => (error ? reject(error) : resolve())),
  );
  return puerto;
}
(async () => {
  console.log(
    'Se usarán un contenedor y una API temporales. No se detiene el entorno de desarrollo.',
  );
  // Un puerto explícito se conserva al detener y arrancar el contenedor.
  const puertoFijo = await puertoDisponible();
  ejecutar(
    'docker',
    [
      'run',
      '-d',
      '--name',
      nombre,
      '--label',
      etiqueta + '=true',
      '-e',
      'POSTGRES_PASSWORD',
      '-e',
      'POSTGRES_USER=portal_pruebas',
      '-e',
      'POSTGRES_DB=portal_pruebas',
      '-p',
      `127.0.0.1:${puertoFijo}:5432`,
      'postgres:17-alpine',
    ],
    true,
  );
  creado = true;
  let listo = false;
  for (let i = 0; i < 80; i++) {
    const r = spawnSync(
      'docker',
      [
        'exec',
        nombre,
        'pg_isready',
        '-U',
        'portal_pruebas',
        '-d',
        'portal_pruebas',
      ],
      { stdio: 'ignore', timeout: 5000 },
    );
    if (r.status === 0) {
      listo = true;
      break;
    }
    await pausa(500);
  }
  if (!listo) throw new Error('La base temporal no inició a tiempo.');
  const puerto = ejecutar('docker', ['port', nombre, '5432/tcp'], true)
    .split(':')
    .at(-1);
  entorno.DATABASE_URL = `postgresql://portal_pruebas:${entorno.POSTGRES_PASSWORD}@127.0.0.1:${puerto}/portal_pruebas?schema=public`;
  entorno.PRUEBAS_CAIDAS = '1';
  entorno.CONTENEDOR_PRUEBAS_CAIDAS = nombre;
  entorno.NODE_ENV = 'test';
  ejecutar(process.execPath, [
    require.resolve('prisma/build/index.js'),
    'migrate',
    'deploy',
  ]);
  ejecutar(process.execPath, [
    require.resolve('prisma/build/index.js'),
    'db',
    'execute',
    '--file',
    'prisma/carga_datos_iniciales.sql',
  ]);
  const salida = path.join(raiz, '.trabajo-local', 'pruebas-recuperacion');
  mkdirSync(salida, { recursive: true });
  const evidencia = path.join(
    salida,
    'resultado-' + new Date().toISOString().replaceAll(':', '-') + '.json',
  );
  console.log(
    'Jest detendrá y reiniciará procesos reales; duración aproximada: dos minutos.',
  );
  ejecutar(process.execPath, [
    '--experimental-vm-modules',
    require.resolve('jest/bin/jest'),
    '--config',
    './test/jest-e2e.json',
    '--runInBand',
    'recuperacion-dia17',
    '--json',
    '--outputFile',
    evidencia,
  ]);
  console.log('Evidencia local: ' + evidencia);
})()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => {
    if (creado && /^portal-pruebas-caida-[a-f0-9-]{36}$/.test(nombre)) {
      const etiquetaReal = spawnSync(
        'docker',
        [
          'inspect',
          '--format',
          '{{ index .Config.Labels "' + etiqueta + '" }}',
          nombre,
        ],
        { encoding: 'utf8', timeout: 10000 },
      );
      if (etiquetaReal.status === 0 && etiquetaReal.stdout.trim() === 'true') {
        const limpieza = spawnSync('docker', ['rm', '-f', '-v', nombre], {
          stdio: 'ignore',
          timeout: 30000,
        });
        if (limpieza.status !== 0) {
          console.error('No se pudo retirar el contenedor temporal: ' + nombre);
          process.exitCode = 1;
        } else
          console.log('Contenedor temporal y volumen de pruebas eliminados.');
      } else {
        console.error(
          'No se retiró el contenedor: no se pudo verificar su etiqueta. Nombre: ' +
            nombre,
        );
        process.exitCode = 1;
      }
    }
  });
