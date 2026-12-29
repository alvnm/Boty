// ===== PRUEBAS: APAGADO Y CÓDIGO DE SALIDA =====
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createShutdown } from '@/utils/shutdown.js';

afterEach(() => {
  vi.useRealTimers();
});

/** Dependencias falsas: cada prueba cambia lo que haga falta */
function dependencies(overrides: Partial<Parameters<typeof createShutdown>[0]> = {}) {
  const exit = vi.fn();
  const closeSessions = vi.fn(async () => {});
  const destroyClient = vi.fn();
  const log = vi.fn();
  const shutdown = createShutdown({ closeSessions, destroyClient, exit, log, limitMs: 10_000, ...overrides });
  return { shutdown, exit, closeSessions, destroyClient, log };
}

describe('createShutdown', () => {
  it('SIGINT/SIGTERM (código 0): cierra sesiones, destruye el cliente y sale con 0', async () => {
    const { shutdown, exit, closeSessions, destroyClient } = dependencies();

    await shutdown(0);

    expect(closeSessions).toHaveBeenCalledTimes(1);
    expect(destroyClient).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('excepción no capturada (código 1): cierra sesiones y sale con código distinto de 0', async () => {
    const { shutdown, exit, closeSessions } = dependencies();

    await shutdown(1);

    expect(closeSessions).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('una excepción mientras el apagado normal está en curso sale con código 1 y no cierra dos veces', async () => {
    let finish!: () => void;
    const closeSessions = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { shutdown, exit } = dependencies({ closeSessions });

    const normal = shutdown(0);
    const crash = shutdown(1);
    finish();
    await Promise.all([normal, crash]);

    expect(closeSessions).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('un SIGINT repetido durante el apagado no vuelve a cerrar ni cambia el código', async () => {
    let finish!: () => void;
    const closeSessions = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { shutdown, exit } = dependencies({ closeSessions });

    const first = shutdown(0);
    const second = shutdown(0);
    finish();
    await Promise.all([first, second]);

    expect(closeSessions).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('si falla el cierre de sesiones, sigue, destruye el cliente y sale con código distinto de 0', async () => {
    const error = new Error('fallo al cerrar');
    const { shutdown, exit, destroyClient, log } = dependencies({
      closeSessions: vi.fn(async () => {
        throw error;
      }),
    });

    await shutdown(0);

    expect(destroyClient).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('[Shutdown]'), error);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('si falla destruir el cliente, sale con código distinto de 0', async () => {
    const { shutdown, exit } = dependencies({
      destroyClient: vi.fn(() => {
        throw new Error('fallo al destruir');
      }),
    });

    await shutdown(0);

    expect(exit).toHaveBeenCalledWith(1);
  });

  it('si el apagado se cuelga, fuerza la salida tras el límite con código distinto de 0', async () => {
    vi.useFakeTimers();
    const { shutdown, exit } = dependencies({
      closeSessions: vi.fn(() => new Promise<void>(() => {})),
      limitMs: 5_000,
    });

    void shutdown(0);
    expect(exit).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5_000);

    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });
});
