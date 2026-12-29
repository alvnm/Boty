// ===== PRUEBAS: NIVEL DE LOG =====
import { describe, it, expect, vi } from 'vitest';
import { applyLogLevel } from '@/utils/logLevel.js';

// Consola falsa: no toca la consola global de vitest. "spies" guarda las funciones originales.
function fakeConsole() {
  const spies = {
    debug: vi.fn(),
    log: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
  return { console: { ...spies }, spies };
}

/** Qué métodos siguen escribiendo tras aplicar el nivel */
function activeMethods(
  target: ReturnType<typeof fakeConsole>['console'],
  spies: ReturnType<typeof fakeConsole>['spies'],
): string[] {
  const all = ['debug', 'log', 'info', 'warn', 'error'] as const;
  for (const m of all) target[m]('prueba');
  return all.filter((m) => spies[m].mock.calls.length > 0);
}

describe('applyLogLevel', () => {
  it('con debug deja pasar todos los mensajes', () => {
    const { console: target, spies } = fakeConsole();
    applyLogLevel(target, 'debug');

    expect(activeMethods(target, spies)).toEqual(['debug', 'log', 'info', 'warn', 'error']);
  });

  it('con info oculta debug y deja log, info, warn y error', () => {
    const { console: target, spies } = fakeConsole();
    applyLogLevel(target, 'info');

    expect(activeMethods(target, spies)).toEqual(['log', 'info', 'warn', 'error']);
  });

  it('con warn oculta debug, log e info', () => {
    const { console: target, spies } = fakeConsole();
    applyLogLevel(target, 'warn');

    expect(activeMethods(target, spies)).toEqual(['warn', 'error']);
  });

  it('con error solo deja error', () => {
    const { console: target, spies } = fakeConsole();
    applyLogLevel(target, 'error');

    expect(activeMethods(target, spies)).toEqual(['error']);
  });
});
