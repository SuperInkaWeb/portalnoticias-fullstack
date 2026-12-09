import { PublicacionesProceso } from './publicaciones.proceso';
import type { PublicacionesService } from './publicaciones.service';

describe('Ciclo automático de publicaciones', () => {
  const anterior = process.env.NODE_ENV;
  const configuracion = process.env.PUBLICACIONES_AUTOMATICAS;
  const resumen = {
    publicadas: 0,
    expiradas: 0,
    canceladas: 0,
    omitidas: 0,
    errores: 0,
    retiradas: 0,
  };
  const vaciar = async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  };
  beforeEach(() => {
    jest.useFakeTimers();
    process.env.NODE_ENV = 'development';
    delete process.env.PUBLICACIONES_AUTOMATICAS;
  });
  afterEach(() => {
    jest.useRealTimers();
    if (anterior === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = anterior;
    if (configuracion === undefined)
      delete process.env.PUBLICACIONES_AUTOMATICAS;
    else process.env.PUBLICACIONES_AUTOMATICAS = configuracion;
  });
  function crear(ejecutarCiclo = jest.fn().mockResolvedValue(resumen)) {
    return {
      ejecutarCiclo,
      proceso: new PublicacionesProceso({
        ejecutarCiclo,
      } as unknown as PublicacionesService),
    };
  }
  it('ejecuta al arrancar y cada treinta segundos; al cerrar no vuelve a ejecutar', async () => {
    const { proceso, ejecutarCiclo } = crear();
    proceso.onApplicationBootstrap();
    await vaciar();
    expect(ejecutarCiclo).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(30000);
    await vaciar();
    expect(ejecutarCiclo).toHaveBeenCalledTimes(2);
    await proceso.onModuleDestroy();
    jest.advanceTimersByTime(60000);
    expect(ejecutarCiclo).toHaveBeenCalledTimes(2);
  });
  it('no superpone ciclos y espera el trabajo abierto antes de cerrarse', async () => {
    let terminar!: (value: typeof resumen) => void;
    const llamada = jest.fn(
      () =>
        new Promise<typeof resumen>((resolve) => {
          terminar = resolve;
        }),
    );
    const proceso = new PublicacionesProceso({
      ejecutarCiclo: llamada,
    } as unknown as PublicacionesService);
    proceso.onApplicationBootstrap();
    jest.advanceTimersByTime(90000);
    expect(llamada).toHaveBeenCalledTimes(1);
    let cerrado = false;
    const cierre = proceso.onModuleDestroy().then(() => {
      cerrado = true;
    });
    await vaciar();
    expect(cerrado).toBe(false);
    terminar(resumen);
    await cierre;
    expect(cerrado).toBe(true);
  });
  it('reintenta después de un fallo de conexión', async () => {
    const llamada = jest
      .fn()
      .mockRejectedValueOnce(new Error('Sin conexión'))
      .mockResolvedValue(resumen);
    const { proceso } = crear(llamada);
    proceso.onApplicationBootstrap();
    await vaciar();
    jest.advanceTimersByTime(30000);
    await vaciar();
    expect(llamada).toHaveBeenCalledTimes(2);
    await proceso.onModuleDestroy();
  });
  it.each(['entorno', 'configuracion'])(
    'permite desactivar el proceso mediante %s',
    async (modo) => {
      if (modo === 'entorno') process.env.NODE_ENV = 'test';
      else process.env.PUBLICACIONES_AUTOMATICAS = 'false';
      const { proceso, ejecutarCiclo } = crear();
      proceso.onApplicationBootstrap();
      jest.advanceTimersByTime(60000);
      expect(ejecutarCiclo).not.toHaveBeenCalled();
      await proceso.onModuleDestroy();
    },
  );
});
