// ===== PRUEBAS: APAGADO Y CÓDIGO DE SALIDA =====
import { describe, it, expect, vi, afterEach } from 'vitest';
import { crearApagado } from '@/utils/apagado.js';

afterEach(() => {
  vi.useRealTimers();
});

/** Dependencias falsas: cada prueba cambia lo que haga falta */
function dependencias(overrides: Partial<Parameters<typeof crearApagado>[0]> = {}) {
  const salir = vi.fn();
  const cerrarSesiones = vi.fn(async () => {});
  const destruirCliente = vi.fn();
  const log = vi.fn();
  const apagar = crearApagado({ cerrarSesiones, destruirCliente, salir, log, limiteMs: 10_000, ...overrides });
  return { apagar, salir, cerrarSesiones, destruirCliente, log };
}

describe('crearApagado', () => {
  it('SIGINT/SIGTERM (código 0): cierra sesiones, destruye el cliente y sale con 0', async () => {
    const { apagar, salir, cerrarSesiones, destruirCliente } = dependencias();

    await apagar(0);

    expect(cerrarSesiones).toHaveBeenCalledTimes(1);
    expect(destruirCliente).toHaveBeenCalledTimes(1);
    expect(salir).toHaveBeenCalledTimes(1);
    expect(salir).toHaveBeenCalledWith(0);
  });

  it('excepción no capturada (código 1): cierra sesiones y sale con código distinto de 0', async () => {
    const { apagar, salir, cerrarSesiones } = dependencias();

    await apagar(1);

    expect(cerrarSesiones).toHaveBeenCalledTimes(1);
    expect(salir).toHaveBeenCalledWith(1);
  });

  it('una excepción mientras el apagado normal está en curso sale con código 1 y no cierra dos veces', async () => {
    let terminar!: () => void;
    const cerrarSesiones = vi.fn(() => new Promise<void>(resolve => { terminar = resolve; }));
    const { apagar, salir } = dependencias({ cerrarSesiones });

    const normal = apagar(0);
    const caida = apagar(1);
    terminar();
    await Promise.all([normal, caida]);

    expect(cerrarSesiones).toHaveBeenCalledTimes(1);
    expect(salir).toHaveBeenCalledTimes(1);
    expect(salir).toHaveBeenCalledWith(1);
  });

  it('un SIGINT repetido durante el apagado no vuelve a cerrar ni cambia el código', async () => {
    let terminar!: () => void;
    const cerrarSesiones = vi.fn(() => new Promise<void>(resolve => { terminar = resolve; }));
    const { apagar, salir } = dependencias({ cerrarSesiones });

    const primera = apagar(0);
    const segunda = apagar(0);
    terminar();
    await Promise.all([primera, segunda]);

    expect(cerrarSesiones).toHaveBeenCalledTimes(1);
    expect(salir).toHaveBeenCalledTimes(1);
    expect(salir).toHaveBeenCalledWith(0);
  });

  it('si falla el cierre de sesiones, sigue, destruye el cliente y sale con código distinto de 0', async () => {
    const error = new Error('fallo al cerrar');
    const { apagar, salir, destruirCliente, log } = dependencias({
      cerrarSesiones: vi.fn(async () => {
        throw error;
      }),
    });

    await apagar(0);

    expect(destruirCliente).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('[Shutdown]'), error);
    expect(salir).toHaveBeenCalledWith(1);
  });

  it('si falla destruir el cliente, sale con código distinto de 0', async () => {
    const { apagar, salir } = dependencias({
      destruirCliente: vi.fn(() => {
        throw new Error('fallo al destruir');
      }),
    });

    await apagar(0);

    expect(salir).toHaveBeenCalledWith(1);
  });

  it('si el apagado se cuelga, fuerza la salida tras el límite con código distinto de 0', async () => {
    vi.useFakeTimers();
    const { apagar, salir } = dependencias({
      cerrarSesiones: vi.fn(() => new Promise<void>(() => {})),
      limiteMs: 5_000,
    });

    void apagar(0);
    expect(salir).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5_000);

    expect(salir).toHaveBeenCalledTimes(1);
    expect(salir).toHaveBeenCalledWith(1);
  });
});
