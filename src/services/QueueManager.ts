// ===== GESTOR DE COLAS POR SERVIDOR =====
import { GuildState } from '@/structures/GuildState.js';
import type { LoopMode } from '@/types';
import { getConfig } from '@/config/index.js';

export interface QueueManagerOptions {
  maxQueueSize?: number;
  defaultVolume?: number;
  defaultLoopMode?: LoopMode;
}

/**
 * Gestiona el estado (cola, voz, configuración) de todos los servidores
 * Single source of truth para GuildState
 */
export class QueueManager {
  private states = new Map<string, GuildState>();
  private readonly options: Required<QueueManagerOptions>;

  constructor(options: QueueManagerOptions = {}) {
    const config = getConfig();

    this.options = {
      maxQueueSize: options.maxQueueSize ?? config.MAX_QUEUE_SIZE,
      defaultVolume: options.defaultVolume ?? config.DEFAULT_VOLUME,
      defaultLoopMode: options.defaultLoopMode ?? 'off',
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

  /** Obtiene todas las colas activas */
  getAllStates(): Map<string, GuildState> {
    return new Map(this.states);
  }
}
