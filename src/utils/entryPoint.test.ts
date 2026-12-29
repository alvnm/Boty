// ===== PRUEBAS: PUNTO DE ENTRADA =====
import { describe, it, expect } from 'vitest';
import { pathToFileURL } from 'node:url';
import { isEntryPoint } from '@/utils/entryPoint.js';

describe('isEntryPoint', () => {
  it('reconoce el script cuando la ruta tiene espacios', () => {
    const script = '/home/usuario/Mi Carpeta/Boty/src/commands/deploy.ts';
    expect(isEntryPoint(pathToFileURL(script).href, script)).toBe(true);
  });

  it('reconoce el script cuando la ruta tiene acentos', () => {
    const script = '/home/usuario/Música/Bot ñandú/src/commands/deploy.ts';
    expect(isEntryPoint(pathToFileURL(script).href, script)).toBe(true);
  });

  it('no reconoce otro módulo como punto de entrada', () => {
    const modulo = '/home/usuario/Mi Carpeta/Boty/src/events/ready.ts';
    const script = '/home/usuario/Mi Carpeta/Boty/src/commands/deploy.ts';
    expect(isEntryPoint(pathToFileURL(modulo).href, script)).toBe(false);
  });

  it('devuelve false si no hay argv[1]', () => {
    const modulo = '/home/usuario/Boty/src/commands/deploy.ts';
    expect(isEntryPoint(pathToFileURL(modulo).href, undefined)).toBe(false);
  });
});
