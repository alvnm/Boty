// ===== GESTOR DE COLAS POR SERVIDOR =====
import { GuildState } from '@/structures/GuildState.js';
import type { GuildSettings, LoopMode, QueueTrack } from '@/types';
import { getConfig } from '@/config/index.js';

export interface QueueManagerOptions {
  maxQueueSize?: number;
  defaultVolume?: number;
  defaultLoopMode?: LoopMode;
  idleTimeoutMs?: number;
  onIdleDisconnect: (guildId: string) => Promise<void>;
}

/**
 * Gestiona el estado (cola, voz, configuración) de todos los servidores
 * Single source of truth para GuildState
 */
export class QueueManager {
  private states = new Map<string, GuildState>();
  private readonly options: Required<QueueManagerOptions>;

  constructor(options: QueueManagerOptions) {
    const config = getConfig();

    this.options = {
      maxQueueSize: options.maxQueueSize ?? config.MAX_QUEUE_SIZE,
      defaultVolume: options.defaultVolume ?? config.DEFAULT_VOLUME,
      defaultLoopMode: options.defaultLoopMode ?? 'off',
      idleTimeoutMs: options.idleTimeoutMs ?? config.VOICE_IDLE_TIMEOUT,
      onIdleDisconnect: options.onIdleDisconnect,
    };
  }

  /** Obtiene o crea el estado para un servidor */
  getState(guildId: string): GuildState {
    let state = this.states.get(guildId);
    if (!state) {
      state = new GuildState(guildId, {
        maxQueueSize: this.options.maxQueueSize,
        defaultVolume: this.options.defaultVolume,
        defaultLoopMode: this.options.defaultLoopMode,
        idleTimeoutMs: this.options.idleTimeoutMs,
        onIdleTimeout: this.handleIdleTimeout.bind(this),
      });
      this.states.set(guildId, state);
    }
    return state;
  }

  /** Verifica si existe estado para un servidor */
  hasState(guildId: string): boolean {
    return this.states.has(guildId);
  }

  /** Elimina el estado de un servidor (cleanup) */
  deleteState(guildId: string): boolean {
    const state = this.states.get(guildId);
    if (state) {
      state.destroy();
      return this.states.delete(guildId);
    }
    return false;
  }

  /** Obtiene la cola de un servidor */
  getQueue(guildId: string) {
    return this.getState(guildId).queue;
  }

  /** Obtiene todas las colas activas (para stats/debug) */
  getAllStates(): Map<string, GuildState> {
    return new Map(this.states);
  }

  /** Obtiene estadísticas globales */
  getStats(): object {
    let totalQueued = 0;
    let totalPlaying = 0;
    let connected = 0;

    for (const state of this.states.values()) {
      totalQueued += state.queue.length;
      if (state.queue.isPlaying) totalPlaying++;
      if (state.voiceState.connected) connected++;
    }

    return {
      guilds: this.states.size,
      totalQueued,
      totalPlaying,
      connected,
    };
  }

  // ===== CALLBACKS INTERNOS =====

  private async handleIdleTimeout(guildId: string): Promise<void> {
    console.log(`[QueueManager] Timeout de inactividad para guild ${guildId}`);
    await this.options.onIdleDisconnect(guildId);
  }

  // ===== LIMPIEZA GLOBAL =====

  async destroyAll(): Promise<void> {
    for (const [guildId, state] of this.states) {
      state.destroy();
      try {
        await this.options.onIdleDisconnect(guildId);
      } catch (error) {
        console.error(`[QueueManager] Error desconectando guild ${guildId}:`, error);
      }
    }
    this.states.clear();
  }
}