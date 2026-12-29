// ===== PRUEBAS: COLA DE REPRODUCCIÓN =====
import { describe, it, expect } from 'vitest';
import { Queue, type AdvanceReason } from '@/structures/Queue.js';
import { createTrack } from '@/structures/Track.js';
import type { LoopMode, QueueTrack } from '@/types';

function track(title: string): QueueTrack {
  return createTrack({
    title,
    author: 'Artista',
    duration: 100,
    source: 'youtube_music',
    url: `https://music.youtube.com/watch?v=${title}`,
    requestedBy: 'user-1',
    requestedAt: 0,
  });
}

function queueWith(titles: string[], { loop = 'off' as LoopMode, maxSize = 200 } = {}) {
  const queue = new Queue({ maxSize });
  queue.setLoopMode(loop);
  queue.add(titles.map(track));
  return queue;
}

const current = (queue: Queue) => queue.current?.title ?? null;
const upcoming = (queue: Queue) => queue.upcoming.map((t) => t.title);

describe('añadir', () => {
  it('la primera canción queda como actual y el resto como pendientes', () => {
    const queue = queueWith(['a', 'b', 'c']);

    expect(current(queue)).toBe('a');
    expect(upcoming(queue)).toEqual(['b', 'c']);
    expect(queue.length).toBe(2);
  });

  it('como siguiente, se pone delante de las pendientes', () => {
    const queue = queueWith(['a', 'b']);

    queue.insertNext(track('n'));

    expect(upcoming(queue)).toEqual(['n', 'b']);
  });

  it('el límite cuenta solo las pendientes y dice cuántas entraron', () => {
    const queue = queueWith(['a'], { maxSize: 2 });

    expect(queue.add(['b', 'c', 'd'].map(track))).toBe(2);
    expect(queue.add(track('e'))).toBe(0);
    expect(queue.insertNext(track('e'))).toBe(0);
    expect(upcoming(queue)).toEqual(['b', 'c']);
  });

  it('las canciones ya sonadas no ocupan sitio', () => {
    const queue = queueWith(['a', 'b'], { maxSize: 1 });

    queue.advance('finished');

    expect(queue.add(track('c'))).toBe(1);
  });

  it('con límite 0 no hay tope', () => {
    const queue = queueWith(
      Array.from({ length: 500 }, (_, i) => `${i}`),
      { maxSize: 0 },
    );

    expect(queue.length).toBe(499);
  });

  it('tras terminar la cola, lo nuevo es lo que suena', () => {
    const queue = queueWith(['a']);
    queue.advance('finished');

    queue.add(track('b'));

    expect(current(queue)).toBe('b');
  });
});

describe('tabla de avance', () => {
  // [motivo, bucle, actual después, pendientes después]
  it.each<[AdvanceReason, LoopMode, string, string[]]>([
    ['finished', 'off', 'b', ['c']],
    ['finished', 'track', 'a', ['b', 'c']],
    ['finished', 'queue', 'b', ['c', 'a']],
    ['skip', 'off', 'b', ['c']],
    ['skip', 'track', 'b', ['c']],
    ['skip', 'queue', 'b', ['c', 'a']],
    ['error', 'off', 'b', ['c']],
    ['error', 'track', 'b', ['c']],
    ['error', 'queue', 'b', ['c']],
  ])('%s con bucle %s', (reason, loop, expected, rest) => {
    const queue = queueWith(['a', 'b', 'c'], { loop });

    queue.advance(reason);

    expect(current(queue)).toBe(expected);
    expect(upcoming(queue)).toEqual(rest);
  });

  // Con una sola canción
  it.each<[AdvanceReason, LoopMode, string | null]>([
    ['finished', 'off', null],
    ['finished', 'track', 'a'],
    ['finished', 'queue', 'a'],
    ['skip', 'off', null],
    ['skip', 'track', null],
    ['skip', 'queue', 'a'],
    ['error', 'off', null],
    ['error', 'track', null],
    ['error', 'queue', null],
  ])('%s con bucle %s y una sola canción', (reason, loop, expected) => {
    const queue = queueWith(['a'], { loop });

    queue.advance(reason);

    expect(current(queue)).toBe(expected);
  });

  it.each<[LoopMode, string | null]>([
    ['off', null],
    ['track', 'a'],
    ['queue', 'a'],
  ])('al terminar sola con bucle %s, la siguiente prevista de una sola canción es %s', (loop, expected) => {
    expect(queueWith(['a'], { loop }).peekNext()?.title ?? null).toBe(expected);
  });
});

describe('saltar a una posición (1 = siguiente)', () => {
  it.each([
    [1, 'b', ['c', 'd']],
    [2, 'c', ['d']],
    [3, 'd', []],
  ])('posición %i', (position, expected, rest) => {
    const queue = queueWith(['a', 'b', 'c', 'd']);

    expect(queue.jumpTo(position)?.title).toBe(expected);
    expect(upcoming(queue)).toEqual(rest);
  });

  it('con bucle de cola las saltadas van al final, en orden', () => {
    const queue = queueWith(['a', 'b', 'c', 'd'], { loop: 'queue' });

    queue.jumpTo(3);

    expect(current(queue)).toBe('d');
    expect(upcoming(queue)).toEqual(['a', 'b', 'c']);
  });

  it.each([0, 3, -1, 1.5])('la posición inexistente %s no altera la cola', (position) => {
    const queue = queueWith(['a', 'b', 'c']);

    expect(queue.jumpTo(position)).toBeNull();
    expect(current(queue)).toBe('a');
    expect(upcoming(queue)).toEqual(['b', 'c']);
  });
});

describe('vaciar y reiniciar', () => {
  it('vaciar conserva la actual y devuelve cuántas quitó', () => {
    const queue = queueWith(['a', 'b', 'c']);

    expect(queue.clearUpcoming()).toBe(2);
    expect(current(queue)).toBe('a');
    expect(queue.length).toBe(0);
  });

  it('reiniciar lo borra todo', () => {
    const queue = queueWith(['a', 'b', 'c']);
    queue.advance('finished');

    queue.reset();

    expect([current(queue), upcoming(queue)]).toEqual([null, []]);
    expect(queue.isEmpty).toBe(true);
  });
});

describe('quitar una pendiente (1 = siguiente)', () => {
  it.each([
    [1, 'b', ['c', 'd']],
    [2, 'c', ['b', 'd']],
    [3, 'd', ['b', 'c']],
  ])('posición %i', (position, removed, rest) => {
    const queue = queueWith(['a', 'b', 'c', 'd'], { loop: 'queue' });

    expect(queue.removeAt(position)?.title).toBe(removed);
    expect(current(queue)).toBe('a');
    expect(upcoming(queue)).toEqual(rest);
  });

  it.each([0, 3, -1, 1.5])('la posición inexistente %s no altera la cola', (position) => {
    const queue = queueWith(['a', 'b', 'c']);

    expect(queue.removeAt(position)).toBeNull();
    expect(upcoming(queue)).toEqual(['b', 'c']);
  });
});

describe('mezclar las pendientes', () => {
  /** Devuelve los valores en orden, como haría `Math.random` */
  const sequence =
    (...values: number[]) =>
    () =>
      values.shift()!;

  it('baraja según el azar recibido, sin tocar la actual', () => {
    const queue = queueWith(['a', 'b', 'c', 'd']);

    queue.shuffle(sequence(0, 0));

    expect(current(queue)).toBe('a');
    expect(upcoming(queue)).toEqual(['c', 'd', 'b']);
  });

  it.each([0, 0.3, 0.7, 0.999999])('con azar %s no pierde ni repite ninguna', (value) => {
    const titles = ['b', 'c', 'd', 'e', 'f', 'g'];
    const queue = queueWith(['a', ...titles]);

    queue.shuffle(() => value);

    expect(upcoming(queue).sort()).toEqual(titles);
    expect(current(queue)).toBe('a');
  });

  it.each([[[]], [['a']], [['a', 'b']]])('con menos de dos pendientes (%j) no cambia nada', (titles) => {
    const queue = queueWith(titles);

    queue.shuffle(() => 0);

    expect(current(queue)).toBe(titles[0] ?? null);
    expect(upcoming(queue)).toEqual(titles.slice(1));
  });
});
