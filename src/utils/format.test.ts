// ===== PRUEBAS: UTILIDADES DE FORMATO =====
import { describe, it, expect } from 'vitest';
import { formatDurationSec, truncate, createProgressBar } from '@/utils/format.js';

describe('formatDurationSec', () => {
  it('formatea minutos y segundos como M:SS, con la duración en segundos', () => {
    expect(formatDurationSec(0)).toBe('0:00');
    expect(formatDurationSec(65)).toBe('1:05');
  });

  it('añade horas cuando la duración las alcanza', () => {
    expect(formatDurationSec(3_600)).toBe('1:00:00');
    expect(formatDurationSec(3_723)).toBe('1:02:03');
  });

  it('descarta las fracciones de segundo', () => {
    expect(formatDurationSec(65.9)).toBe('1:05');
  });

  it('devuelve un marcador si la duración no es válida', () => {
    expect(formatDurationSec(-1)).toBe('??:??');
    expect(formatDurationSec(Number.NaN)).toBe('??:??');
  });
});

describe('truncate', () => {
  it('no toca los textos que caben', () => {
    expect(truncate('abc', 5)).toBe('abc');
  });

  it('corta y añade elipsis respetando la longitud máxima', () => {
    const result = truncate('abcdef', 4);
    expect(result).toBe('abc…');
    expect(result).toHaveLength(4);
  });
});

describe('createProgressBar', () => {
  it('llena la mitad de la barra al 50%', () => {
    expect(createProgressBar(5, 10, 10, '#', '-')).toBe('#####-----');
  });

  it('distingue lleno de vacío con los caracteres por defecto', () => {
    const bar = createProgressBar(5, 10, 4);
    expect(bar).toBe('━━──');
  });

  it('usa solo el carácter vacío si no hay duración', () => {
    expect(createProgressBar(0, 0, 4, '#', '-')).toBe('----');
  });
});
