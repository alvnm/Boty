// ===== PRUEBAS: NIVEL DE LOG =====
import { describe, it, expect, vi } from 'vitest';
import { aplicarNivelLog } from '@/utils/logLevel.js';

// Consola falsa: no toca la consola global de vitest. "espias" guarda las funciones originales.
function consolaFalsa() {
  const espias = {
    debug: vi.fn(),
    log: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
  return { consola: { ...espias }, espias };
}

/** Qué métodos siguen escribiendo tras aplicar el nivel */
function metodosActivos(
  consola: ReturnType<typeof consolaFalsa>['consola'],
  espias: ReturnType<typeof consolaFalsa>['espias'],
): string[] {
  const todos = ['debug', 'log', 'info', 'warn', 'error'] as const;
  for (const m of todos) consola[m]('prueba');
  return todos.filter(m => espias[m].mock.calls.length > 0);
}

describe('aplicarNivelLog', () => {
  it('con debug deja pasar todos los mensajes', () => {
    const { consola, espias } = consolaFalsa();
    aplicarNivelLog(consola, 'debug');

    expect(metodosActivos(consola, espias)).toEqual(['debug', 'log', 'info', 'warn', 'error']);
  });

  it('con info oculta debug y deja log, info, warn y error', () => {
    const { consola, espias } = consolaFalsa();
    aplicarNivelLog(consola, 'info');

    expect(metodosActivos(consola, espias)).toEqual(['log', 'info', 'warn', 'error']);
  });

  it('con warn oculta debug, log e info', () => {
    const { consola, espias } = consolaFalsa();
    aplicarNivelLog(consola, 'warn');

    expect(metodosActivos(consola, espias)).toEqual(['warn', 'error']);
  });

  it('con error solo deja error', () => {
    const { consola, espias } = consolaFalsa();
    aplicarNivelLog(consola, 'error');

    expect(metodosActivos(consola, espias)).toEqual(['error']);
  });
});
