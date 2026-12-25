// ===== NIVEL DE LOG =====
// Silencia en la consola los mensajes menos graves que LOG_LEVEL.

export type NivelLog = 'debug' | 'info' | 'warn' | 'error';

/** Gravedad de cada nivel: a mayor número, más grave */
const GRAVEDAD: Record<NivelLog, number> = { debug: 0, info: 1, warn: 2, error: 3 };

/** Métodos de consola y el nivel al que pertenecen (console.log equivale a info) */
const METODOS: Record<'debug' | 'log' | 'info' | 'warn' | 'error', NivelLog> = {
  debug: 'debug',
  log: 'info',
  info: 'info',
  warn: 'warn',
  error: 'error',
};

type Consola = Record<keyof typeof METODOS, (...args: unknown[]) => void>;

/**
 * Sustituye por no-op los métodos de consola menos graves que el nivel indicado.
 * Recibe el objeto de consola para poder probarlo sin tocar la consola global.
 */
export function aplicarNivelLog(consola: Consola, nivel: NivelLog): void {
  for (const [metodo, nivelMetodo] of Object.entries(METODOS) as [keyof Consola, NivelLog][]) {
    if (GRAVEDAD[nivelMetodo] < GRAVEDAD[nivel]) {
      consola[metodo] = () => {};
    }
  }
}
