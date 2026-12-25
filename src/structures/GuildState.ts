// ===== ESTADO POR SERVIDOR (GUILD) =====
import { Queue } from './Queue.js';
import type { GuildSettings, VoiceState, PlaybackState } from '@/types';

export interface GuildStateData {
  queue: Queue;
  voiceState: VoiceState;
  playbackState: PlaybackState;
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
  }

  setPlaybackState(state: PlaybackState): void {
    this.playbackState = state;
  }

  setConnecting(value: boolean): void {
    this.connecting = value;
  }

  setTextChannelId(channelId: string | undefined): void {
    this.textChannelId = channelId;
  }

  // ===== LIMPIEZA =====

  destroy(): void {
    this.queue.reset();
  }
}
