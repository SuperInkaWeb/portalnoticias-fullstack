const ramas = { qa: 'qa/entrega-diciembre', produccion: 'main' };

function validarRama(entorno, rama) {
  if (!Object.hasOwn(ramas, entorno) || rama !== ramas[entorno])
    throw new Error('La rama no corresponde al ambiente de nube.');
}

function conexionLocal(valor) {
  const url = URL.parse(valor || '');
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    [...url.searchParams.keys()].some((clave) =>
      ['host', 'hostaddr', 'port', 'service'].includes(clave.toLowerCase()),
    )
  )
    throw new Error('Se requiere PostgreSQL local.');
  return url.href;
}

function conexionNeon(valor, env) {
  if (!Object.hasOwn(ramas, env.APP_ENV))
    throw new Error('APP_ENV debe ser qa o produccion.');
  const sufijo = env.APP_ENV === 'qa' ? 'QA' : 'PROD';
  const host = env['NEON_HOST_' + sufijo];
  const otroHost =
    env[env.APP_ENV === 'qa' ? 'NEON_HOST_PROD' : 'NEON_HOST_QA'];
  const base = env['NEON_DATABASE_' + sufijo];
  const url = URL.parse(valor || '');
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !host ||
    !base ||
    url.hostname !== host ||
    host === otroHost ||
    url.pathname !== '/' + base ||
    !url.username ||
    !url.password ||
    !/^[a-z0-9-]+\.(?:[a-z0-9-]+\.)+neon\.tech$/.test(host) ||
    host.split('.')[0].endsWith('-pooler') ||
    (url.port && url.port !== '5432') ||
    url.hash
  )
    throw new Error(
      'El endpoint directo o la base Neon no corresponden al ambiente autorizado.',
    );

  const permitidos = {
    sslmode: 'verify-full',
    schema: 'public',
    channel_binding: 'require',
  };
  if (
    env.NODE_TLS_REJECT_UNAUTHORIZED === '0' ||
    url.searchParams.get('sslmode') !== 'verify-full' ||
    [...url.searchParams].some(
      ([clave, contenido]) =>
        !Object.hasOwn(permitidos, clave) ||
        permitidos[clave] !== contenido ||
        url.searchParams.getAll(clave).length !== 1,
    )
  )
    throw new Error(
      'La conexión Neon exige TLS verify-full y parámetros autorizados.',
    );
  return url.href;
}

module.exports = { conexionLocal, conexionNeon, validarRama };
