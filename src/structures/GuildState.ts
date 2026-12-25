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

  private idleTimeout?: ReturnType<typeof setTimeout>;
  private readonly onIdleTimeout: (guildId: string) => void;
  private readonly idleTimeoutMs: number;

  constructor(
    guildId: string,
    options: {
      maxQueueSize?: number;
      defaultVolume?: number;
      defaultLoopMode?: GuildSettings['loopMode'];
      idleTimeoutMs?: number;
      onIdleTimeout: (guildId: string) => void;
    }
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

    this.idleTimeoutMs = options.idleTimeoutMs ?? 300_000;
    this.onIdleTimeout = options.onIdleTimeout;
    this.resetIdleTimer();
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

  /** Actualiza timestamp de última actividad y reinicia timer de idle */
  touch(): void {
    this.lastActivity = Date.now();
    this.resetIdleTimer();
  }

  // ===== TIMER DE INACTIVIDAD =====

  private resetIdleTimer(): void {
    if (this.idleTimeout) {
      clearTimeout(this.idleTimeout);
    }

    // Solo iniciar timer si está conectado y no hay reproducción activa
    if (this.voiceState.connected && this.playbackState === 'idle') {
      this.idleTimeout = setTimeout(() => {
        this.onIdleTimeout(this.voiceState.guildId);
      }, this.idleTimeoutMs);
    }
  }

  /** Cancela el timer de idle (ej. al iniciar reproducción) */
  cancelIdleTimer(): void {
    if (this.idleTimeout) {
      clearTimeout(this.idleTimeout);
      this.idleTimeout = undefined;
    }
  }

  /** Fuerza desconexión por inactividad (llamado desde timer o externo) */
  forceIdleDisconnect(): void {
    this.cancelIdleTimer();
    this.onIdleTimeout(this.voiceState.guildId);
  }

  // ===== LIMPIEZA =====

  destroy(): void {
    this.cancelIdleTimer();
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