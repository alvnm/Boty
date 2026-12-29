// ===== NIVEL DE LOG =====
// Silencia en la consola los mensajes menos graves que LOG_LEVEL.

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** Gravedad de cada nivel: a mayor número, más grave */
const SEVERITY: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

/** Métodos de consola y el nivel al que pertenecen (console.log equivale a info) */
const METHODS: Record<'debug' | 'log' | 'info' | 'warn' | 'error', LogLevel> = {
  debug: 'debug',
  log: 'info',
  info: 'info',
  warn: 'warn',
  error: 'error',
};

type ConsoleLike = Record<keyof typeof METHODS, (...args: unknown[]) => void>;

/**
 * Sustituye por no-op los métodos de consola menos graves que el nivel indicado.
 * Recibe el objeto de consola para poder probarlo sin tocar la consola global.
 */
export function applyLogLevel(target: ConsoleLike, level: LogLevel): void {
  for (const [method, methodLevel] of Object.entries(METHODS) as [keyof ConsoleLike, LogLevel][]) {
    if (SEVERITY[methodLevel] < SEVERITY[level]) {
      target[method] = () => {};
    }
  }
}
