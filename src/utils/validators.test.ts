// ===== PRUEBAS: VALIDADORES =====
import { describe, it, expect } from 'vitest';
import { validateVolumeInput, isValidSnowflake, sanitizeSearchQuery } from '@/utils/validators.js';

describe('validateVolumeInput', () => {
  it('acepta un volumen dentro de rango, en texto o número', () => {
    expect(validateVolumeInput('50')).toBe(50);
    expect(validateVolumeInput(75)).toBe(75);
  });

  it('recorta los valores fuera de 0-100', () => {
    expect(validateVolumeInput(150)).toBe(100);
    expect(validateVolumeInput(-5)).toBe(0);
  });

  it('devuelve null si no es un número', () => {
    expect(validateVolumeInput('abc')).toBeNull();
  });
});

describe('isValidSnowflake', () => {
  it('acepta identificadores de 17 a 20 dígitos', () => {
    expect(isValidSnowflake('12345678901234567')).toBe(true);
    expect(isValidSnowflake('12345678901234567890')).toBe(true);
  });

  it('rechaza textos y longitudes incorrectas', () => {
    expect(isValidSnowflake('1234')).toBe(false);
    expect(isValidSnowflake('abc')).toBe(false);
  });
});

describe('sanitizeSearchQuery', () => {
  it('conserva & y #, que forman parte de nombres de artistas y canciones', () => {
    expect(sanitizeSearchQuery('  Simon & Garfunkel #1 ')).toBe('Simon & Garfunkel #1');
  });
});

describe('sanitizeSearchQuery con solo caracteres quitados', () => {
  it('devuelve vacío si no queda nada útil', () => {
    expect(sanitizeSearchQuery(' @@@ <> {} ')).toBe('');
  });
});
