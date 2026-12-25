// ===== APAGADO Y CÓDIGO DE SALIDA =====
// Un único camino de apagado para SIGINT, SIGTERM y excepciones no capturadas.

/** Tiempo máximo que se espera al cierre de sesiones antes de salir a la fuerza */
const LIMITE_APAGADO_MS = 10_000;

export interface OpcionesApagado {
  /** Detiene la música y desconecta de todos los canales de voz */
  cerrarSesiones: () => Promise<void>;
  /** Cierra la conexión con Discord */
  destruirCliente: () => void;
  /** Termina el proceso con el código dado */
  salir: (codigo: number) => void;
  limiteMs?: number;
  log?: (mensaje: string, error?: unknown) => void;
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
export function crearApagado(opciones: OpcionesApagado): (codigo: number) => Promise<void> {
  const limiteMs = opciones.limiteMs ?? LIMITE_APAGADO_MS;
  const log = opciones.log ?? ((mensaje: string, error?: unknown) => console.error(mensaje, error ?? ''));

  let promesa: Promise<void> | null = null;
  let codigo = 0;
  let terminado = false;
  let temporizador: ReturnType<typeof setTimeout> | undefined;

  const salirUnaVez = (): void => {
    if (terminado) return;
    terminado = true;
    clearTimeout(temporizador);
    opciones.salir(codigo);
  };

  return (codigoSolicitado: number): Promise<void> => {
    codigo = Math.max(codigo, codigoSolicitado);
    if (promesa) return promesa;

    temporizador = setTimeout(() => {
      log('[Shutdown] El cierre tarda demasiado, se fuerza la salida');
      codigo = Math.max(codigo, 1);
      salirUnaVez();
    }, limiteMs);

    promesa = (async () => {
      try {
        await opciones.cerrarSesiones();
      } catch (error) {
        log('[Shutdown] Error cerrando las sesiones de voz', error);
        codigo = Math.max(codigo, 1);
      }

      try {
        opciones.destruirCliente();
      } catch (error) {
        log('[Shutdown] Error cerrando la conexión con Discord', error);
        codigo = Math.max(codigo, 1);
      }

      if (codigo === 0) {
        console.log('[Shutdown] ✅ Bot cerrado correctamente');
      }
      salirUnaVez();
    })();

    return promesa;
  };
}
