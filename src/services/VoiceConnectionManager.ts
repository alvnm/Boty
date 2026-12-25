// ===== GESTOR DE CONEXIONES DE VOZ =====
import {
  joinVoiceChannel,
  createAudioPlayer,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  VoiceConnectionDisconnectReason,
  entersState,
  VoiceConnection,
  AudioPlayer,
  DiscordGatewayAdapterCreator,
} from '@discordjs/voice';
import { Guild } from 'discord.js';
import { QueueManager } from './QueueManager.js';
import { watchCloseCodes } from './voiceCloseCode.js';
import type { PlaybackState } from '@/types';

/**
 * Tramas de 20 ms seguidas sin datos que se aguantan (unos 5 s) antes de cortar el audio.
 * El final normal no las espera: se nota en que el stream se cierra.
 */
const MAX_MISSED_FRAMES = 250;

export interface VoiceConnectionOptions {
  connectTimeout?: number;
  /** Margen para que un corte se recupere antes de dar la conexión por perdida */
  reconnectTimeout?: number;
  /** Cada cuánto se pide volver a entrar si la librería no lo hace sola */
  rejoinDelay?: number;
  /** La conexión no se recuperó: hay que cerrar la sesión */
  onLost?: (guildId: string) => Promise<void>;
}

/**
 * Espera a que la conexión vuelva a estar lista, hasta que se aborte `signal`.
 * A diferencia de `entersState`, un `error` de la conexión (p. ej. de red) no corta la espera.
 */
function waitForReady(connection: VoiceConnection, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (ready: boolean) => {
      connection.off(VoiceConnectionStatus.Ready, onReady);
      signal.removeEventListener('abort', onAbort);
      resolve(ready);
    };
    const onReady = () => finish(true);
    const onAbort = () => finish(false);
    connection.once(VoiceConnectionStatus.Ready, onReady);
    signal.addEventListener('abort', onAbort);
  });
}

/**
 * Maneja conexiones de voz, recuperación ante cortes y ciclo de vida del AudioPlayer
 */
export class VoiceConnectionManager {
  private connections = new Map<string, VoiceConnection>();
  private players = new Map<string, AudioPlayer>();
  /** Esperas en curso a que una conexión esté lista; abortarlas cancela sus temporizadores */
  private connectWaits = new Map<string, AbortController>();
  private recoveries = new Map<string, AbortController>();
  private readonly queueManager: QueueManager;
  private readonly options: Required<VoiceConnectionOptions>;

  constructor(queueManager: QueueManager, options: VoiceConnectionOptions = {}) {
    this.queueManager = queueManager;
    this.options = {
      connectTimeout: options.connectTimeout ?? 15_000,
      reconnectTimeout: options.reconnectTimeout ?? 20_000,
      rejoinDelay: options.rejoinDelay ?? 5_000,
      onLost: options.onLost ?? ((guildId) => this.disconnect(guildId)),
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

    const wait = new AbortController();
    const deadline = setTimeout(() => wait.abort(), this.options.connectTimeout);
    this.connectWaits.set(guildId, wait);

    try {
      await entersState(connection, VoiceConnectionStatus.Ready, wait.signal);
    } catch (error) {
      const code = lastCloseCode() ?? 'ninguno';
      const status = connection.state.status;
      console.error(`[VoiceConnectionManager] No se pudo conectar en guild ${guildId}: estado ${status}, código de cierre ${code}`);
      if (status !== VoiceConnectionStatus.Destroyed) connection.destroy();
      if (this.connections.get(guildId) === connection) this.connections.delete(guildId);
      throw new Error(
        `No se pudo conectar al canal de voz (código de cierre: ${code}): ${error instanceof Error ? error.message : 'Desconocido'}`,
      );
    } finally {
      clearTimeout(deadline);
      if (this.connectWaits.get(guildId) === wait) this.connectWaits.delete(guildId);
    }

    if (this.connections.get(guildId) !== connection) {
      throw new Error('La conexión de voz se canceló');
    }

    const player = createAudioPlayer({ behaviors: { maxMissedFrames: MAX_MISSED_FRAMES } });
    connection.subscribe(player);

    this.players.set(guildId, player);

    const state = this.queueManager.getState(guildId);
    state.updateVoiceState({
      connected: true,
      selfDeaf: true,
      selfMute: false,
    });

    this.setupConnectionListeners(guildId, connection, player);

    console.log(`[VoiceConnectionManager] Conectado a guild ${guildId}, canal ${channelId}`);
    return player;
  }

  /** Sale del canal y cancela las esperas pendientes. Llamarlo dos veces no hace nada más. */
  async disconnect(guildId: string): Promise<void> {
    const connection = this.connections.get(guildId);
    const player = this.players.get(guildId);
    // Se olvidan antes de cortar, para que sus últimos avisos ya no se atiendan
    this.connections.delete(guildId);
    this.players.delete(guildId);

    this.connectWaits.get(guildId)?.abort();
    this.connectWaits.delete(guildId);
    const recovery = this.recoveries.get(guildId);
    if (recovery) {
      this.recoveries.delete(guildId);
      recovery.abort();
      if (this.queueManager.hasState(guildId)) this.queueManager.getState(guildId).setConnecting(false);
    }

    player?.stop(true);
    // Destruir dos veces lanza un error
    if (connection && connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();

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
    connection.on('stateChange', (oldState, newState) => {
      // Una conexión ya cerrada o sustituida no dice nada de la sesión actual
      if (this.connections.get(guildId) !== connection) return;

      if (newState.status === VoiceConnectionStatus.Disconnected) {
        const code = 'closeCode' in newState ? newState.closeCode : 'ninguno';
        console.log(
          `[VoiceConnectionManager] Desconectado guild ${guildId}: motivo ${newState.reason}, código de cierre ${code}`,
        );
      }

      if (newState.status === VoiceConnectionStatus.Destroyed) {
        // Destruida sin pasar por `disconnect`: no hay nada que recuperar
        this.lose(guildId);
      } else if (oldState.status === VoiceConnectionStatus.Ready && newState.status !== VoiceConnectionStatus.Ready) {
        void this.recover(guildId, connection);
      }
    });

    connection.on('error', (error) => {
      console.error(`[VoiceConnectionManager] Error de conexión guild ${guildId}:`, error);
    });

    player.on('error', (error) => {
      console.error(`[VoiceConnectionManager] Error del player guild ${guildId}:`, error);
    });

    const report = (playback: PlaybackState) => () => {
      if (this.players.get(guildId) !== player) return;
      this.queueManager.getState(guildId).setPlaybackState(playback);
    };
    player.on(AudioPlayerStatus.Idle, report('idle'));
    player.on(AudioPlayerStatus.Playing, report('playing'));
    player.on(AudioPlayerStatus.Paused, report('paused'));
    player.on(AudioPlayerStatus.Buffering, report('buffering'));
  }

  /**
   * Espera a que un corte se arregle solo; si no, da la conexión por perdida.
   * Mientras tanto el canal sigue contando como el del bot (`connecting`).
   */
  private async recover(guildId: string, connection: VoiceConnection): Promise<void> {
    if (this.recoveries.has(guildId)) return;
    const recovery = new AbortController();
    this.recoveries.set(guildId, recovery);

    const state = this.queueManager.getState(guildId);
    state.updateVoiceState({ connected: false });
    state.setConnecting(true);
    console.log(`[VoiceConnectionManager] Corte en guild ${guildId}, esperando a que se recupere`);

    const deadline = setTimeout(() => recovery.abort(), this.options.reconnectTimeout);
    const rejoin = setInterval(() => {
      const { state: current } = connection;
      // Tras un 4014 (WebSocketClose) no se vuelve a entrar: puede haber sido una expulsión
      if (current.status === VoiceConnectionStatus.Disconnected
        && current.reason !== VoiceConnectionDisconnectReason.WebSocketClose) {
        connection.rejoin();
      }
    }, this.options.rejoinDelay);

    // `false` si venció el margen o `disconnect` canceló la espera
    const recovered = await waitForReady(connection, recovery.signal);
    clearTimeout(deadline);
    clearInterval(rejoin);

    // Cancelada por `disconnect`: ya no hay sesión que atender
    if (this.recoveries.get(guildId) !== recovery) return;
    this.recoveries.delete(guildId);
    state.setConnecting(false);

    if (!recovered) return this.lose(guildId);
    state.updateVoiceState({ connected: true });
    console.log(`[VoiceConnectionManager] Conexión recuperada en guild ${guildId}`);
  }

  private lose(guildId: string): void {
    console.warn(`[VoiceConnectionManager] Conexión perdida en guild ${guildId}`);
    this.options.onLost(guildId).catch((error) => {
      console.error(`[VoiceConnectionManager] Error cerrando la sesión de guild ${guildId}:`, error);
    });
  }
}
