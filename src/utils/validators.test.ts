// ===== PRUEBAS: VALIDADORES =====
import { describe, it, expect } from 'vitest';
import { sanitizeSearchQuery } from '@/utils/validators.js';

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
