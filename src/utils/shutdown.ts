// ===== APAGADO Y CÓDIGO DE SALIDA =====
// Un único camino de apagado para SIGINT, SIGTERM y excepciones no capturadas.

/** Tiempo máximo que se espera al cierre de sesiones antes de salir a la fuerza */
const SHUTDOWN_LIMIT_MS = 10_000;

export interface ShutdownOptions {
  /** Detiene la música y desconecta de todos los canales de voz */
  closeSessions: () => Promise<void>;
  /** Cierra la conexión con Discord */
  destroyClient: () => void;
  /** Termina el proceso con el código dado */
  exit: (code: number) => void;
  limitMs?: number;
  log?: (message: string, error?: unknown) => void;
}

/**
 * Crea la función de apagado. Se llama con 0 para una parada normal (SIGINT/SIGTERM)
 * y con 1 tras una excepción no capturada.
 *
 * - Las llamadas repetidas comparten el mismo apagado; el código final es el más alto
 *   (una caída durante un apagado normal sale con 1).
 * - Si cerrar falla, se sigue con el resto y la salida es con código 1.
 * - Si el apagado se cuelga, se fuerza la salida con código 1 tras el límite.
 */
export function createShutdown(options: ShutdownOptions): (code: number) => Promise<void> {
  const limitMs = options.limitMs ?? SHUTDOWN_LIMIT_MS;
  const log = options.log ?? ((message: string, error?: unknown) => console.error(message, error ?? ''));

  let promise: Promise<void> | null = null;
  let code = 0;
  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const exitOnce = (): void => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    options.exit(code);
  };

  return (requestedCode: number): Promise<void> => {
    code = Math.max(code, requestedCode);
    if (promise) return promise;

    timer = setTimeout(() => {
      log('[Shutdown] El cierre tarda demasiado, se fuerza la salida');
      code = Math.max(code, 1);
      exitOnce();
    }, limitMs);

    promise = (async () => {
      try {
        await options.closeSessions();
      } catch (error) {
        log('[Shutdown] Error cerrando las sesiones de voz', error);
        code = Math.max(code, 1);
      }

      try {
        options.destroyClient();
      } catch (error) {
        log('[Shutdown] Error cerrando la conexión con Discord', error);
        code = Math.max(code, 1);
      }

      if (code === 0) {
        console.log('[Shutdown] ✅ Bot cerrado correctamente');
      }
      exitOnce();
    })();

    return promise;
  };
}
