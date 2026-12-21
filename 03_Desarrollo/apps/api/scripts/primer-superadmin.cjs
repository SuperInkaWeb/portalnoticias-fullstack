// Solo ejecución explícita por consola; no ofrece un endpoint de alta pública.
const { readFileSync } = require('node:fs');
const { isAbsolute } = require('node:path');
const {
  conexionLocal,
  conexionNeon,
  validarRama,
} = require('./destino-postgres.cjs');

function validarIdentidad(datos) {
  const claves = ['nombre', 'correo', 'emisor', 'sujeto', 'conexion'];
  if (
    !datos ||
    claves.some((k) => typeof datos[k] !== 'string' || !datos[k].trim()) ||
    Object.keys(datos).some((k) => !claves.includes(k))
  )
    throw new Error(
      'Se requieren nombre, correo, emisor, sujeto y conexion verificados.',
    );
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.correo) ||
    !/^https:\/\/[^\s]+\/$/.test(datos.emisor) ||
    datos.nombre.length > 120 ||
    datos.sujeto.length > 255 ||
    datos.conexion.length > 255
  )
    throw new Error('Identidad o correo no válidos.');
}

async function verificarIdentidadAuth0(datos, env, consultar = fetch) {
  validarIdentidad(datos);
  const emisor = env.AUTH0_ISSUER_BASE_URL;
  if (
    !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.auth0\.com\/$/.test(
      emisor || '',
    ) ||
    datos.emisor !== emisor
  )
    throw new Error(
      'El emisor debe coincidir con el dominio canónico del tenant autorizado.',
    );
  if (!env.B07_AUTH0_CLIENT_ID || !env.B07_AUTH0_CLIENT_SECRET)
    throw new Error('Faltan credenciales temporales de verificación.');

  async function json(url, opciones) {
    const respuesta = await consultar(url, {
      ...opciones,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!respuesta.ok) throw new Error('Auth0 no pudo verificar la identidad.');
    return respuesta.json();
  }
  const audiencia = emisor + 'api/v2/';
  const token = await json(emisor + 'oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: env.B07_AUTH0_CLIENT_ID,
      client_secret: env.B07_AUTH0_CLIENT_SECRET,
      audience: audiencia,
    }),
  });
  if (typeof token.access_token !== 'string' || !token.access_token)
    throw new Error('Auth0 no entregó autorización.');
  const usuario = await json(
    audiencia + 'users/' + encodeURIComponent(datos.sujeto),
    {
      headers: { Authorization: 'Bearer ' + token.access_token },
    },
  );
  if (
    usuario.user_id !== datos.sujeto ||
    usuario.email_verified !== true ||
    usuario.blocked === true ||
    typeof usuario.email !== 'string' ||
    usuario.email.toLowerCase() !== datos.correo.toLowerCase() ||
    !Array.isArray(usuario.identities) ||
    !usuario.identities.some(
      (i) =>
        i.connection === datos.conexion &&
        i.provider + '|' + i.user_id === datos.sujeto,
    )
  )
    throw new Error(
      'Sujeto, correo verificado o conexión distintos de la identidad autorizada.',
    );
}

async function crearPrimerSuperadmin(prisma, datos) {
  validarIdentidad(datos);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(40405)`;
    const administradores = await tx.usuario.findMany({
      where: { rol: { codigo: 'superadmin' } },
      include: { identidades: true },
    });
    if (administradores.length) {
      const mismo = administradores.length === 1 && administradores[0];
      if (
        mismo &&
        mismo.activo &&
        mismo.correo === datos.correo &&
        mismo.nombre_usuario === datos.nombre &&
        mismo.identidades.some(
          (i) =>
            i.activa &&
            i.emisor === datos.emisor &&
            i.sujeto === datos.sujeto &&
            i.conexion === datos.conexion,
        )
      )
        return { creado: false };
      throw new Error(
        'Ya existe un Superadmin; el alta inicial no cambia usuarios ni roles.',
      );
    }
    if (
      (await tx.usuario.findUnique({ where: { correo: datos.correo } })) ||
      (await tx.identidadAcceso.findUnique({
        where: {
          emisor_sujeto: { emisor: datos.emisor, sujeto: datos.sujeto },
        },
      }))
    )
      throw new Error(
        'Correo o identidad ya registrados; no se conceden privilegios automáticamente.',
      );
    const rol = await tx.rol.findUniqueOrThrow({
      where: { codigo: 'superadmin' },
    });
    const usuario = await tx.usuario.create({
      data: {
        id_rol: rol.id_rol,
        nombre_usuario: datos.nombre,
        correo: datos.correo,
        activo: true,
        identidades: {
          create: {
            emisor: datos.emisor,
            sujeto: datos.sujeto,
            conexion: datos.conexion,
            activa: true,
          },
        },
      },
    });
    await tx.eventoHistorial.create({
      data: {
        origen: 'sistema',
        accion: 'primer_superadmin_creado',
        elemento_tipo: 'usuario',
        id_elemento: usuario.id_usuario,
      },
    });
    return { creado: true };
  });
}

async function main() {
  const [modo, confirmar, ...otros] = process.argv.slice(2);
  const remoto = modo === '--remoto';
  if (
    confirmar !== '--confirmar' ||
    otros.length ||
    (!remoto && (!modo || !isAbsolute(modo)))
  )
    throw new Error('Indica un JSON local absoluto o --remoto, y --confirmar.');
  const datos = JSON.parse(
    (remoto
      ? process.env.B07_ADMIN_IDENTIDAD || ''
      : readFileSync(modo, 'utf8')
    ).replace(/^\uFEFF/, ''),
  );
  const { config } = require('dotenv');
  const { resolve } = require('node:path');
  if (!remoto)
    config({ path: resolve(__dirname, '../../../.env'), quiet: true });
  if (remoto && process.env.RENDER)
    validarRama(process.env.APP_ENV, process.env.RENDER_GIT_BRANCH);
  if (remoto && process.env.GITHUB_ACTIONS)
    validarRama(process.env.APP_ENV, process.env.GITHUB_REF_NAME);
  const connectionString = remoto
    ? conexionNeon(process.env.DATABASE_DIRECT_URL, process.env)
    : conexionLocal(
        process.env.DATABASE_DIRECT_URL || process.env.DATABASE_URL,
      );
  if (remoto) await verificarIdentidadAuth0(datos, process.env);
  const { PrismaClient } = require('../dist/generado/prisma/client.js');
  const { PrismaPg } = require('@prisma/adapter-pg');
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  try {
    console.log(await crearPrimerSuperadmin(prisma, datos));
  } finally {
    await prisma.$disconnect();
  }
}
module.exports = { crearPrimerSuperadmin, verificarIdentidadAuth0 };
if (require.main === module)
  main().catch(() => {
    console.error(
      'Alta inicial no realizada. Verifica el archivo privado, la identidad autorizada y los usuarios existentes.',
    );
    process.exitCode = 1;
  });
