// ===== COLA DE REPRODUCCIÓN POR SERVIDOR =====
import type { QueueTrack, LoopMode, GuildSettings } from '@/types';
import { cloneTrack } from './Track.js';

export interface QueueOptions {
  /** Máximo de canciones pendientes; 0 significa sin límite */
  maxSize?: number;
  defaultSettings?: Partial<GuildSettings>;
}

/** Por qué deja de sonar la actual: termina sola, salto manual o fallo */
export type AdvanceReason = 'finished' | 'skip' | 'error';

const HISTORY_SIZE = 50;

/**
 * Canción actual, pendientes e historial.
 * Invariante: si no hay actual, no hay pendientes.
 */
export class Queue {
  private _current: QueueTrack | null = null;
  private _upcoming: QueueTrack[] = [];
  private _history: QueueTrack[] = [];
  private settings: GuildSettings;
  private readonly maxSize: number;

  constructor(options: QueueOptions = {}) {
    this.maxSize = options.maxSize ?? 200;
    this.settings = {
      volume: options.defaultSettings?.volume ?? 0.5,
      loopMode: options.defaultSettings?.loopMode ?? 'off',
    };
  }

  // ===== CONSULTAS =====

  get current(): QueueTrack | null {
    return this._current;
  }

  get upcoming(): readonly QueueTrack[] {
    return this._upcoming;
  }

  /** Ya sonadas, de la más antigua a la más reciente */
  get history(): readonly QueueTrack[] {
    return this._history;
  }

  /** Número de canciones pendientes */
  get length(): number {
    return this._upcoming.length;
  }

  get isEmpty(): boolean {
    return !this._current;
  }

  get volume(): number {
    return this.settings.volume;
  }

  get loopMode(): LoopMode {
    return this.settings.loopMode;
  }

  /** La que sonará si la actual termina sola */
  peekNext(): QueueTrack | null {
    if (this.loopMode === 'track') return this._current;
    return this._upcoming[0] ?? (this.loopMode === 'queue' ? this._current : null);
  }

  // ===== AJUSTES =====

  setVolume(volume: number): void {
    this.settings.volume = Math.max(0, Math.min(1, volume));
  }

  setLoopMode(mode: LoopMode): void {
    this.settings.loopMode = mode;
  }

  // ===== OPERACIONES =====

  /** Añade al final y devuelve cuántas entraron */
  add(tracks: QueueTrack | QueueTrack[]): number {
    return this.insert(tracks, this._upcoming.length);
  }

  /** Añade justo después de la actual y devuelve cuántas entraron */
  insertNext(tracks: QueueTrack | QueueTrack[]): number {
    return this.insert(tracks, 0);
  }

  /** Aplica la tabla de avance y devuelve la nueva actual */
  advance(reason: AdvanceReason): QueueTrack | null {
    const finished = this._current;
    if (!finished) return null;
    if (reason === 'finished' && this.loopMode === 'track') return finished;

    this.retire([finished], reason !== 'error');
    this._current = this._upcoming.shift() ?? null;
    return this._current;
  }

  /**
   * Salta a una posición de las pendientes (1 = siguiente).
   * Devuelve `null`, sin alterar nada, si la posición no existe.
   */
  jumpTo(position: number): QueueTrack | null {
    const target = this._upcoming[position - 1];
    if (!this._current || !target) return null;

    const skipped = [this._current, ...this._upcoming.splice(0, position).slice(0, -1)];
    this._current = target;
    this.retire(skipped, true);
    return target;
  }

  /** Quita las pendientes y devuelve cuántas eran */
  clearUpcoming(): number {
    return this._upcoming.splice(0).length;
  }

  reset(): void {
    this._current = null;
    this._upcoming = [];
    this._history = [];
  }

  private insert(tracks: QueueTrack | QueueTrack[], index: number): number {
    const toAdd = (Array.isArray(tracks) ? tracks : [tracks]).map(cloneTrack);
    let added = 0;

    // Sin actual, la primera pasa directamente a serlo y no cuenta para el límite
    if (!this._current && toAdd.length > 0) {
      this._current = toAdd.shift()!;
      added++;
    }

    const space = this.maxSize > 0 ? Math.max(0, this.maxSize - this._upcoming.length) : toAdd.length;
    const fitting = toAdd.slice(0, space);
    this._upcoming.splice(index, 0, ...fitting);
    return added + fitting.length;
  }

  /** Manda al historial y, con bucle de cola, de vuelta al final de las pendientes */
  private retire(tracks: QueueTrack[], mayRepeat: boolean): void {
    this._history.push(...tracks);
    this._history.splice(0, Math.max(0, this._history.length - HISTORY_SIZE));
    if (mayRepeat && this.loopMode === 'queue') this._upcoming.push(...tracks);
  }
}
