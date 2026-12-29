// ===== PRUEBAS: UTILIDADES DE FORMATO =====
import { describe, it, expect } from 'vitest';
import { formatDurationSec, truncate, createProgressBar, formatQueueTracks } from '@/utils/format.js';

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

describe('formatQueueTracks', () => {
  const extreme = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      title: `T${i}`.padEnd(400, 'ñ'),
      author: `A${i}`.padEnd(400, '€'),
      duration: 99_999 * 3_600,
      url: 'https://music.youtube.com/watch?v=x',
      raw: { isLive: false },
    }));

  it('nunca supera 1024 caracteres, ni con 10 canciones de horas, títulos y autores larguísimos y posiciones de tres cifras', () => {
    const text = formatQueueTracks(extreme(10), 991);

    expect(text.length).toBeLessThanOrEqual(1024);
    const lines = text.split('\n');
    expect(lines).toHaveLength(10);
    expect(lines.map((line) => line.match(/^(\d+)\./)?.[1])).toEqual([
      '991',
      '992',
      '993',
      '994',
      '995',
      '996',
      '997',
      '998',
      '999',
      '1000',
    ]);
  });

  it('mantiene el límite con una sola canción y con cualquier número de canciones de una página', () => {
    for (let n = 1; n <= 10; n++) {
      expect(formatQueueTracks(extreme(n), 1_000_000_000).length).toBeLessThanOrEqual(1024);
    }
  });

  it('sin recortar lo que cabe: títulos de 50 y autores de 30', () => {
    const text = formatQueueTracks(
      [{ title: 'T'.repeat(80), author: 'A'.repeat(80), duration: 200, url: '', raw: {} }],
      1,
    );

    expect(text).toBe(`1. [3:20] **${'T'.repeat(49)}…** - ${'A'.repeat(29)}…`);
  });
});
