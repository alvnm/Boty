// ===== PRUEBAS: UTILIDADES DE FORMATO =====
import { describe, it, expect } from 'vitest';
import { formatDuration, truncate, createProgressBar, escapeMarkdown, userMention } from '@/utils/format.js';

describe('formatDuration', () => {
  it('formatea minutos y segundos como M:SS', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65_000)).toBe('1:05');
  });

  it('añade horas cuando la duración las alcanza', () => {
    expect(formatDuration(3_600_000)).toBe('1:00:00');
    expect(formatDuration(3_723_000)).toBe('1:02:03');
  });

  it('devuelve un marcador si la duración no es válida', () => {
    expect(formatDuration(-1)).toBe('??:??');
    expect(formatDuration(Number.NaN)).toBe('??:??');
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

  it('usa solo el carácter vacío si no hay duración', () => {
    expect(createProgressBar(0, 0, 4, '#', '-')).toBe('----');
  });
});

describe('escapeMarkdown', () => {
  it('escapa los caracteres de formato de Discord', () => {
    expect(escapeMarkdown('*a_b*')).toBe('\\*a\\_b\\*');
  });
});

describe('userMention', () => {
  it('construye la mención de usuario con el alias @/', () => {
    expect(userMention('123')).toBe('<@123>');
  });
});
