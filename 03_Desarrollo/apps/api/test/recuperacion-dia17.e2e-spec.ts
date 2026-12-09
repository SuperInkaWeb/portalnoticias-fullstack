import { fork, spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { PrismaService } from '../src/base-datos/prisma.service';

const conCaidas = process.env.PRUEBAS_CAIDAS === '1' ? describe : describe.skip;
conCaidas('Día 17: interrupciones reales en entorno aislado', () => {
  let prisma: PrismaService, proceso: ChildProcess | undefined, base: string;
  let mensajes = '';
  const contenedor = process.env.CONTENEDOR_PRUEBAS_CAIDAS ?? '';
  const editor = randomUUID(),
    supervisor = randomUUID();
  const pausa = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));
  async function esperar(
    condicion: () => boolean | Promise<boolean>,
    limite = 15000,
  ) {
    const fin = Date.now() + limite;
    while (Date.now() < fin) {
      if (await condicion()) return;
      await pausa(300);
    }
    throw new Error(
      'La recuperación no se completó dentro del tiempo esperado.',
    );
  }
  function docker(accion: 'stop' | 'start') {
    if (!/^portal-pruebas-caida-[a-f0-9-]{36}$/.test(contenedor))
      throw new Error('Solo se puede detener el contenedor temporal.');
    const r = spawnSync(
      'docker',
      [accion, ...(accion === 'stop' ? ['--time', '2'] : []), contenedor],
      { encoding: 'utf8', timeout: 15000 },
    );
    if (r.status !== 0)
      throw new Error('Falló ' + accion + ' del contenedor temporal.');
  }
  async function iniciar() {
    mensajes = '';
    proceso = fork(resolve(__dirname, 'soporte/api-recuperacion.cjs'), [], {
      env: {
        ...process.env,
        NODE_ENV: 'development',
        PUBLICACIONES_AUTOMATICAS: 'true',
      },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    proceso.stdout?.on('data', (d: Buffer) => {
      mensajes += d.toString();
    });
    proceso.stderr?.on('data', (d: Buffer) => {
      mensajes += d.toString();
    });
    await new Promise<void>((aceptar, rechazar) => {
      const reloj = setTimeout(
        () => rechazar(new Error('La API temporal no inició.')),
        15000,
      );
      proceso!.once('exit', () => {
        clearTimeout(reloj);
        rechazar(new Error('La API temporal terminó antes de iniciar.'));
      });
      proceso!.on('message', (m: { tipo?: string; puerto?: number }) => {
        if (m.tipo === 'lista' && m.puerto) {
          base = `http://127.0.0.1:${m.puerto}`;
          clearTimeout(reloj);
          aceptar();
        }
      });
    });
  }
  async function caer() {
    const p = proceso;
    if (!p || p.exitCode !== null || p.signalCode !== null) return;
    await new Promise<void>((aceptar, rechazar) => {
      const reloj = setTimeout(
        () => rechazar(new Error('No terminó la API temporal.')),
        10000,
      );
      p.once('exit', () => {
        clearTimeout(reloj);
        aceptar();
      });
      p.kill('SIGKILL');
    });
    proceso = undefined;
  }
  async function crear(publicarEnMs: number, retirarEnMs?: number) {
    const fecha = new Date(Date.now() + publicarEnMs);
    const retiro =
      retirarEnMs === undefined ? null : new Date(Date.now() + retirarEnMs);
    const n = await prisma.noticia.create({
      data: {
        id_usuario_editor: editor,
        slug: 'caida-' + randomUUID(),
        estado_publicacion: 'programada',
        versiones: {
          create: {
            numero: 1,
            titulo: 'Noticia de recuperación',
            cuerpo_html: '<p>Contenido aprobado de prueba</p>',
            formato: 'nota',
            estado_trabajo: 'cerrada',
            enviada_en: new Date(Date.now() - 60000),
          },
        },
      },
      include: { versiones: true },
    });
    const r = await prisma.revisionEditorial.create({
      data: {
        id_version_noticia: n.versiones[0].id_version_noticia,
        id_usuario_supervisor: supervisor,
        decision: 'aprobada',
        modalidad_autorizada: 'programada',
        decidida_en: new Date(Date.now() - 30000),
        publicacion_autorizada_en: fecha,
        retiro_autorizado_en: retiro,
        contenido_evaluado: { autorizacion: { destacar: false } },
      },
    });
    await prisma.programacionPublicacion.create({
      data: {
        id_noticia: n.id_noticia,
        id_version_noticia: n.versiones[0].id_version_noticia,
        id_revision_editorial: r.id_revision_editorial,
        id_usuario_supervisor: supervisor,
        publicacion_autorizada_en: fecha,
        retiro_autorizado_en: retiro,
      },
    });
    return { ...n, fecha, retiro };
  }
  type Tema = Awaited<ReturnType<typeof crear>>;
  const estado = (n: Tema) =>
    prisma.noticia.findUniqueOrThrow({ where: { id_noticia: n.id_noticia } });
  const eventos = (n: Tema, accion: string) =>
    prisma.eventoHistorial.count({
      where: { id_noticia: n.id_noticia, accion },
    });
  const publica = async (n: Tema) => {
    try {
      return (
        (
          await fetch(base + '/api/publico/noticias/' + n.slug, {
            signal: AbortSignal.timeout(2000),
          })
        ).status === 200
      );
    } catch {
      return false;
    }
  };
  beforeAll(async () => {
    if (!/^portal-pruebas-caida-[a-f0-9-]{36}$/.test(contenedor))
      throw new Error(
        'Ejecutar mediante test:recuperacion para aislar las pruebas.',
      );
    // Este cliente usa exclusivamente la conexión temporal que entrega el lanzador.
    prisma = new PrismaService();
    for (const [id, codigo] of [
      [editor, 'editor'],
      [supervisor, 'supervisor'],
    ]) {
      const rol = await prisma.rol.findUniqueOrThrow({ where: { codigo } });
      await prisma.usuario.create({
        data: {
          id_usuario: id,
          id_rol: rol.id_rol,
          nombre_usuario: 'Prueba de interrupción',
          activo: true,
        },
      });
    }
  }, 20000);
  afterEach(async () => {
    await caer();
  });
  afterAll(async () => {
    await caer();
    await prisma?.$disconnect();
  });

  it('publica al recuperar la API después del horario aprobado', async () => {
    await iniciar();
    const n = await crear(3000);
    await caer();
    await esperar(() => Date.now() > n.fecha.getTime() + 500);
    expect((await estado(n)).estado_publicacion).toBe('programada');
    await iniciar();
    await esperar(() => publica(n));
    expect((await estado(n)).publicada_en!.getTime()).toBeGreaterThanOrEqual(
      n.fecha.getTime(),
    );
    expect(await eventos(n, 'noticia_publicada')).toBe(1);
  }, 30000);
  it('no publica si toda la vigencia terminó mientras la API estaba caída', async () => {
    await iniciar();
    const n = await crear(1500, 3500);
    await caer();
    await esperar(() => Date.now() > n.retiro!.getTime() + 500);
    await iniciar();
    await esperar(
      async () => (await estado(n)).estado_publicacion === 'expirada',
    );
    expect(await publica(n)).toBe(false);
    expect(await eventos(n, 'noticia_publicada')).toBe(0);
    expect(await eventos(n, 'programacion_expirada')).toBe(1);
  }, 30000);
  it('registra la caducidad pendiente al recuperarse sin borrar la versión pública', async () => {
    const n = await crear(-1000, 5000);
    await iniciar();
    await esperar(() => publica(n));
    await caer();
    await esperar(() => Date.now() > n.retiro!.getTime() + 500);
    await iniciar();
    await esperar(
      async () => (await estado(n)).estado_publicacion === 'expirada',
    );
    expect(await publica(n)).toBe(false);
    expect((await estado(n)).id_version_publica).toBe(
      n.versiones[0].id_version_noticia,
    );
    expect(await eventos(n, 'noticia_expirada')).toBe(1);
  }, 30000);
  it('reintenta y publica sin reiniciar la API al regresar PostgreSQL', async () => {
    await iniciar();
    const n = await crear(3000);
    docker('stop');
    try {
      await esperar(
        () => mensajes.includes('No se pudo completar el ciclo'),
        45000,
      );
    } finally {
      docker('start');
    }
    await esperar(() => publica(n), 50000);
    expect(await eventos(n, 'noticia_publicada')).toBe(1);
    expect(proceso?.exitCode).toBeNull();
  }, 110000);
  it('varios reinicios reales conservan una sola publicación y un solo evento', async () => {
    const n = await crear(-1000);
    for (let i = 0; i < 3; i++) {
      await iniciar();
      await esperar(() => publica(n));
      await caer();
    }
    expect(await eventos(n, 'noticia_publicada')).toBe(1);
  }, 40000);
});
