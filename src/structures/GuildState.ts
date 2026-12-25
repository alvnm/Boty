// ===== ESTADO POR SERVIDOR (GUILD) =====
import { Queue } from './Queue.js';
import type { GuildSettings, VoiceState, PlaybackState } from '@/types';

export interface GuildStateData {
  queue: Queue;
  voiceState: VoiceState;
  playbackState: PlaybackState;
  lastActivity: number;
  textChannelId?: string;
}

/**
 * Contenedor de todo el estado relacionado a un servidor
 * Incluye cola, conexión de voz, configuración y timestamps
 */
export class GuildState {
  public readonly queue: Queue;
  public voiceState: VoiceState;
  public playbackState: PlaybackState = 'idle';
  /** Hay una conexión de voz en curso (aún no lista); su canal está en `voiceState.channelId` */
  public connecting = false;
  public lastActivity: number = Date.now();
  public textChannelId?: string;

  constructor(
    guildId: string,
    options: {
      maxQueueSize?: number;
      defaultVolume?: number;
      defaultLoopMode?: GuildSettings['loopMode'];
    } = {}
  ) {
    this.queue = new Queue({
      maxSize: options.maxQueueSize,
      defaultSettings: {
        volume: options.defaultVolume,
        loopMode: options.defaultLoopMode,
      },
    });

    this.voiceState = {
      connected: false,
      guildId,
      deaf: false,
      mute: false,
      selfDeaf: true, // Bot se sorda a sí mismo por defecto
      selfMute: false,
    };
  }

  // ===== ACTUALIZACIÓN DE ESTADO =====

  updateVoiceState(partial: Partial<VoiceState>): void {
    this.voiceState = { ...this.voiceState, ...partial };
    this.touch();
  }

  setPlaybackState(state: PlaybackState): void {
    this.playbackState = state;
    this.touch();
  }

  setConnecting(value: boolean): void {
    this.connecting = value;
  }

  setTextChannelId(channelId: string | undefined): void {
    this.textChannelId = channelId;
  }

  /** Actualiza el timestamp de última actividad */
  touch(): void {
    this.lastActivity = Date.now();
  }

  // ===== LIMPIEZA =====

  destroy(): void {
    this.queue.reset();
  }

  // ===== SNAPSHOT PARA DEBUG =====

  toSnapshot(): object {
    return {
      guildId: this.voiceState.guildId,
      connected: this.voiceState.connected,
      channelId: this.voiceState.channelId,
      playbackState: this.playbackState,
      queueLength: this.queue.length,
      currentTrack: this.queue.current?.title ?? null,
      volume: this.queue.volume,
      loopMode: this.queue.loopMode,
      lastActivity: this.lastActivity,
    };
  }
}