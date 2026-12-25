// ===== GESTOR DE CONEXIONES DE VOZ =====
import {
  joinVoiceChannel,
  createAudioPlayer,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  entersState,
  VoiceConnection,
  AudioPlayer,
  DiscordGatewayAdapterCreator,
} from '@discordjs/voice';
import { Guild } from 'discord.js';
import { QueueManager } from './QueueManager.js';
import { watchCloseCodes } from './voiceCloseCode.js';

export interface VoiceConnectionOptions {
  connectTimeout?: number;
  maxReconnectAttempts?: number;
  reconnectDelay?: number;
}

/**
 * Maneja conexiones de voz, reconexión automática y ciclo de vida del AudioPlayer
 */
export class VoiceConnectionManager {
  private connections = new Map<string, VoiceConnection>();
  private players = new Map<string, AudioPlayer>();
  private readonly queueManager: QueueManager;
  private readonly options: Required<VoiceConnectionOptions>;

  constructor(queueManager: QueueManager, options: VoiceConnectionOptions = {}) {
    this.queueManager = queueManager;
    this.options = {
      connectTimeout: options.connectTimeout ?? 15_000,
      maxReconnectAttempts: options.maxReconnectAttempts ?? 3,
      reconnectDelay: options.reconnectDelay ?? 5_000,
    };
  }

  async connect(guild: Guild, channelId: string): Promise<AudioPlayer> {
    // Mientras dura la conexión, el canal de destino cuenta como el del bot (control de acceso)
    const state = this.queueManager.getState(guild.id);
    state.setConnecting(true);
    try {
      return await this.join(guild, channelId);
    } finally {
      state.setConnecting(false);
    }
  }

  private async join(guild: Guild, channelId: string): Promise<AudioPlayer> {
    const guildId = guild.id;

    await this.disconnect(guildId);
    // `disconnect` borra el canal; el de destino se fija ya para que /play de otro canal no lo cambie
    this.queueManager.getState(guildId).updateVoiceState({ channelId });

    const connection = joinVoiceChannel({
      channelId,
      guildId,
      adapterCreator: guild.voiceAdapterCreator as DiscordGatewayAdapterCreator,
      selfDeaf: true,
      selfMute: false,
    });

    // Se registra ya para que un `disconnect` (p. ej. /stop) pueda cortar la conexión en curso
    this.connections.set(guildId, connection);

    const lastCloseCode = watchCloseCodes(connection, (message) => {
      console.log(`[VoiceConnectionManager] ${message} (guild ${guildId})`);
    });

    try {
      await entersState(connection, VoiceConnectionStatus.Ready, this.options.connectTimeout);
    } catch (error) {
      const code = lastCloseCode() ?? 'ninguno';
      const status = connection.state.status;
      console.error(`[VoiceConnectionManager] No se pudo conectar en guild ${guildId}: estado ${status}, código de cierre ${code}`);
      if (status !== VoiceConnectionStatus.Destroyed) connection.destroy();
      if (this.connections.get(guildId) === connection) this.connections.delete(guildId);
      throw new Error(
        `No se pudo conectar al canal de voz (código de cierre: ${code}): ${error instanceof Error ? error.message : 'Desconocido'}`,
      );
    }

    if (this.connections.get(guildId) !== connection) {
      throw new Error('La conexión de voz se canceló');
    }

    const player = createAudioPlayer();
    connection.subscribe(player);

    this.players.set(guildId, player);

    const state = this.queueManager.getState(guildId);
    state.updateVoiceState({
      connected: true,
      channelId,
      selfDeaf: true,
      selfMute: false,
    });

    this.setupConnectionListeners(guildId, connection, player);

    console.log(`[VoiceConnectionManager] Conectado a guild ${guildId}, canal ${channelId}`);
    return player;
  }

  async disconnect(guildId: string): Promise<void> {
    const connection = this.connections.get(guildId);
    const player = this.players.get(guildId);

    if (player) {
      player.stop(true);
      this.players.delete(guildId);
    }

    if (connection) {
      // Destruir dos veces lanza un error
      if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
      this.connections.delete(guildId);
    }

    if (this.queueManager.hasState(guildId)) {
      const state = this.queueManager.getState(guildId);
      state.updateVoiceState({
        connected: false,
        channelId: undefined,
      });
    }

    console.log(`[VoiceConnectionManager] Desconectado de guild ${guildId}`);
  }

  getPlayer(guildId: string): AudioPlayer | undefined {
    return this.players.get(guildId);
  }

  getConnection(guildId: string): VoiceConnection | undefined {
    return this.connections.get(guildId);
  }

  isConnected(guildId: string): boolean {
    const connection = this.connections.get(guildId);
    return connection?.state.status === VoiceConnectionStatus.Ready;
  }

  getConnectionState(guildId: string): VoiceConnection['state']['status'] | null {
    return this.connections.get(guildId)?.state.status ?? null;
  }

  private setupConnectionListeners(guildId: string, connection: VoiceConnection, player: AudioPlayer): void {
    connection.on(VoiceConnectionStatus.Disconnected, async (_oldState, newState) => {
      const code = 'closeCode' in newState ? newState.closeCode : 'ninguno';
      console.log(
        `[VoiceConnectionManager] Desconectado guild ${guildId}: motivo ${newState.reason}, código de cierre ${code}`,
      );
      await this.attemptReconnect(guildId);
    });

    connection.on('error', (error) => {
      console.error(`[VoiceConnectionManager] Error de conexión guild ${guildId}:`, error);
    });

    player.on('error', (error) => {
      console.error(`[VoiceConnectionManager] Error del player guild ${guildId}:`, error);
    });

    player.on(AudioPlayerStatus.Idle, () => {
      const state = this.queueManager.getState(guildId);
      state.setPlaybackState('idle');
    });

    player.on(AudioPlayerStatus.Playing, () => {
      const state = this.queueManager.getState(guildId);
      state.setPlaybackState('playing');
    });

    player.on(AudioPlayerStatus.Paused, () => {
      const state = this.queueManager.getState(guildId);
      state.setPlaybackState('paused');
    });

    player.on(AudioPlayerStatus.Buffering, () => {
      const state = this.queueManager.getState(guildId);
      state.setPlaybackState('buffering');
    });
  }

  private async attemptReconnect(guildId: string): Promise<void> {
    const state = this.queueManager.getState(guildId);
    const channelId = state.voiceState.channelId;

    if (!channelId) {
      console.log(`[VoiceConnectionManager] Sin canal para reconectar guild ${guildId}`);
      return;
    }

    state.updateVoiceState({ connected: false });
    console.log(`[VoiceConnectionManager] Reconexión pendiente para guild ${guildId}, canal ${channelId}`);
  }

  async disconnectAll(): Promise<void> {
    for (const guildId of this.connections.keys()) {
      await this.disconnect(guildId);
    }
  }
}