// ===== COLA DE REPRODUCCIÓN POR SERVIDOR =====
import type { QueueTrack, LoopMode, GuildSettings } from '@/types';
import { cloneTrack } from './Track.js';

export interface QueueOptions {
  maxSize?: number;
  defaultSettings?: Partial<GuildSettings>;
}

/**
 * Cola de reproducción thread-safe (single-threaded JS, pero previene race conditions lógicas)
 */
export class Queue {
  private readonly _guildId: string;
  private tracks: QueueTrack[] = [];
  private history: QueueTrack[] = [];
  private currentIndex = -1;
  private settings: GuildSettings;
  private maxSize: number;

  constructor(guildId: string, options: QueueOptions = {}) {
    this._guildId = guildId;
    this.maxSize = options.maxSize ?? 200;
    this.settings = {
      volume: options.defaultSettings?.volume ?? 0.5,
      loopMode: options.defaultSettings?.loopMode ?? 'off',
      autoplay: options.defaultSettings?.autoplay ?? false,
      textChannelId: options.defaultSettings?.textChannelId,
    };
  }

  // ===== GETTERS =====

  get guildId(): string {
    return this._guildId;
  }

  get length(): number {
    return this.tracks.length;
  }

  get currentTrack(): QueueTrack | null {
    if (this.currentIndex >= 0 && this.currentIndex < this.tracks.length) {
      return this.tracks[this.currentIndex];
    }
    return null;
  }

  get nextTrack(): QueueTrack | null {
    const nextIdx = this.currentIndex + 1;
    if (nextIdx >= 0 && nextIdx < this.tracks.length) {
      return this.tracks[nextIdx];
    }
    return null;
  }

  get previousTrack(): QueueTrack | null {
    const prevIdx = this.currentIndex - 1;
    if (prevIdx >= 0 && prevIdx < this.history.length) {
      return this.history[prevIdx];
    }
    return null;
  }

  get isPlaying(): boolean {
    return this.currentIndex >= 0 && this.currentIndex < this.tracks.length;
  }

  get isEmpty(): boolean {
    return this.tracks.length === 0;
  }

  get volume(): number {
    return this.settings.volume;
  }

  get loopMode(): LoopMode {
    return this.settings.loopMode;
  }

  get autoplay(): boolean {
    return this.settings.autoplay;
  }

  get textChannelId(): string | undefined {
    return this.settings.textChannelId;
  }

  get allTracks(): readonly QueueTrack[] {
    return this.tracks;
  }

  get upcomingTracks(): readonly QueueTrack[] {
    return this.tracks.slice(this.currentIndex + 1);
  }

  get historyTracks(): readonly QueueTrack[] {
    return [...this.history].reverse();
  }

  get currentIndexNum(): number {
    return this.currentIndex;
  }

  // ===== SETTINGS =====

  setVolume(volume: number): void {
    this.settings.volume = Math.max(0, Math.min(1, volume));
  }

  setLoopMode(mode: LoopMode): void {
    this.settings.loopMode = mode;
  }

  toggleAutoplay(): boolean {
    this.settings.autoplay = !this.settings.autoplay;
    return this.settings.autoplay;
  }

  setTextChannelId(channelId: string | undefined): void {
    this.settings.textChannelId = channelId;
  }

  getSettings(): GuildSettings {
    return { ...this.settings };
  }

  /**
   * Establece el índice actual (para sincronización con reproductor)
   */
  setCurrentIndex(index: number): void {
    if (index >= -1 && index < this.tracks.length) {
      this.currentIndex = index;
    }
  }

  // ===== OPERACIONES DE COLA =====

  addTracks(tracks: QueueTrack | QueueTrack[]): number {
    const toAdd = Array.isArray(tracks) ? tracks : [tracks];
    const availableSpace = this.maxSize > 0 ? this.maxSize - this.tracks.length : toAdd.length;

    if (availableSpace <= 0) return 0;

    const actualToAdd = toAdd.slice(0, availableSpace).map(cloneTrack);
    this.tracks.push(...actualToAdd);
    return actualToAdd.length;
  }

  insertNext(tracks: QueueTrack | QueueTrack[]): number {
    const toAdd = Array.isArray(tracks) ? tracks : [tracks];
    const insertIndex = this.currentIndex + 1;
    const availableSpace = this.maxSize > 0 ? this.maxSize - this.tracks.length : toAdd.length;

    if (availableSpace <= 0) return 0;

    const actualToAdd = toAdd.slice(0, availableSpace).map(cloneTrack);
    this.tracks.splice(insertIndex, 0, ...actualToAdd);
    return actualToAdd.length;
  }

  remove(index: number): QueueTrack | null {
    if (index < 0 || index >= this.tracks.length) return null;

    const [removed] = this.tracks.splice(index, 1);

    if (index <= this.currentIndex && this.currentIndex > 0) {
      this.currentIndex--;
    } else if (index === this.currentIndex && this.tracks.length === 0) {
      this.currentIndex = -1;
    }

    return removed;
  }

  move(fromIndex: number, toIndex: number): boolean {
    if (fromIndex < 0 || fromIndex >= this.tracks.length) return false;
    if (toIndex < 0 || toIndex >= this.tracks.length) return false;
    if (fromIndex === toIndex) return true;

    const [track] = this.tracks.splice(fromIndex, 1);
    this.tracks.splice(toIndex, 0, track);

    if (fromIndex <= this.currentIndex && toIndex > this.currentIndex) {
      this.currentIndex--;
    } else if (fromIndex >= this.currentIndex && toIndex <= this.currentIndex) {
      this.currentIndex++;
    } else if (fromIndex === this.currentIndex) {
      this.currentIndex = toIndex;
    }

    return true;
  }

  clear(keepCurrent = false): QueueTrack[] {
    const removed = keepCurrent && this.isPlaying
      ? this.tracks.splice(1)
      : this.tracks.splice(keepCurrent && this.isPlaying ? 1 : 0);

    if (!keepCurrent || !this.isPlaying) {
      this.currentIndex = -1;
    }

    return removed.map(cloneTrack);
  }

  shuffle(): void {
    if (this.tracks.length <= 1) return;

    const start = this.currentIndex + 1;
    const toShuffle = this.tracks.splice(start);
    for (let i = toShuffle.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [toShuffle[i], toShuffle[j]] = [toShuffle[j], toShuffle[i]];
    }
    this.tracks.push(...toShuffle);
  }

  // ===== NAVEGACIÓN =====

  next(): QueueTrack | null {
    if (this.tracks.length === 0) {
      this.currentIndex = -1;
      return null;
    }

    if (this.isPlaying) {
      this.history.push(this.tracks[this.currentIndex]);
      if (this.history.length > 50) this.history.shift();
    }

    switch (this.settings.loopMode) {
      case 'track':
        return this.currentTrack;

      case 'queue':
        this.currentIndex++;
        if (this.currentIndex >= this.tracks.length) {
          this.currentIndex = 0;
        }
        return this.currentTrack;

      case 'off':
      default:
        this.currentIndex++;
        if (this.currentIndex >= this.tracks.length) {
          this.currentIndex = -1;
          return null;
        }
        return this.currentTrack;
    }
  }

  previous(): QueueTrack | null {
    if (this.currentIndex <= 0) return null;

    if (this.isPlaying) {
      const current = this.tracks[this.currentIndex];
      this.tracks.splice(this.currentIndex, 1);
      this.tracks.splice(this.currentIndex, 0, current);
    }

    if (this.history.length > 0) {
      const prev = this.history.pop()!;
      this.tracks.splice(this.currentIndex, 0, prev);
      this.currentIndex--;
      return this.currentTrack;
    }

    this.currentIndex--;
    return this.currentTrack;
  }

  jumpTo(index: number): QueueTrack | null {
    if (index < 0 || index >= this.tracks.length) return null;

    if (this.isPlaying && index > this.currentIndex) {
      const skipped = this.tracks.splice(this.currentIndex + 1, index - this.currentIndex);
      this.history.push(...skipped);
      if (this.history.length > 50) this.history.splice(0, this.history.length - 50);
    }

    this.currentIndex = index;
    return this.currentTrack;
  }

  // ===== SERIALIZACIÓN =====

  toJSON(): object {
    return {
      guildId: this._guildId,
      currentIndex: this.currentIndex,
      settings: this.settings,
      tracks: this.tracks.map(t => ({
        id: t.id,
        title: t.title,
        author: t.author,
        duration: t.duration,
        url: t.url,
        source: t.source,
      })),
      history: this.history.map(t => ({
        id: t.id,
        title: t.title,
        author: t.author,
      })),
    };
  }
}