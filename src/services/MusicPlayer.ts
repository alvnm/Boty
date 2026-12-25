// ===== REPRODUCTOR PRINCIPAL (ORQUESTADOR) =====
import {
  createAudioResource,
  AudioResource,
  StreamType,
  AudioPlayer,
} from '@discordjs/voice';
import { Guild, TextChannel } from 'discord.js';
import type { QueueTrack, PlayerEvent } from '@/types';
import { QueueManager } from './QueueManager.js';
import { VoiceConnectionManager } from './VoiceConnectionManager.js';
import { toMusicError, YTMusicService, type IMusicService } from './YTMusicService.js';
import { formatDuration } from '@/utils/format.js';

export interface MusicPlayerOptions {
  queueManager: QueueManager;
  voiceManager: VoiceConnectionManager;
  musicService?: IMusicService;
  defaultNotifyChannel?: (guildId: string) => string | undefined;
}

type TrackEndReason = 'finished' | 'error' | 'skip' | 'stop' | 'queueEnd';

/**
 * Orquesta la reproducción: cola, conexión, streaming, eventos
 * Emite eventos para que la capa de comandos/UI reaccione
 */
export class MusicPlayer {
  private readonly queueManager: QueueManager;
  private readonly voiceManager: VoiceConnectionManager;
  private readonly musicService: IMusicService;
  private readonly defaultNotifyChannel: (guildId: string) => string | undefined;

  private onTrackStartCallbacks: ((event: PlayerEvent) => void)[] = [];
  private onTrackEndCallbacks: ((event: PlayerEvent, reason: TrackEndReason) => void)[] = [];
  private onQueueEndCallbacks: ((guildId: string) => void)[] = [];
  private onErrorCallbacks: ((guildId: string, error: Error, track?: QueueTrack) => void)[] = [];
  private onPlayerErrorCallbacks: ((guildId: string, error: Error) => void)[] = [];

  private currentResources = new Map<string, AudioResource>();
  private destroying = new Set<string>();

  constructor(options: MusicPlayerOptions) {
    this.queueManager = options.queueManager;
    this.voiceManager = options.voiceManager;
    this.musicService = options.musicService ?? new YTMusicService();
    this.defaultNotifyChannel = options.defaultNotifyChannel ?? (() => undefined);
  }

  onTrackStart(cb: (event: PlayerEvent) => void): () => void {
    this.onTrackStartCallbacks.push(cb);
    return () => { this.onTrackStartCallbacks = this.onTrackStartCallbacks.filter(f => f !== cb); };
  }

  onTrackEnd(cb: (event: PlayerEvent, reason: TrackEndReason) => void): () => void {
    this.onTrackEndCallbacks.push(cb);
    return () => { this.onTrackEndCallbacks = this.onTrackEndCallbacks.filter(f => f !== cb); };
  }

  onQueueEnd(cb: (guildId: string) => void): () => void {
    this.onQueueEndCallbacks.push(cb);
    return () => { this.onQueueEndCallbacks = this.onQueueEndCallbacks.filter(f => f !== cb); };
  }

  onError(cb: (guildId: string, error: Error, track?: QueueTrack) => void): () => void {
    this.onErrorCallbacks.push(cb);
    return () => { this.onErrorCallbacks = this.onErrorCallbacks.filter(f => f !== cb); };
  }

  onPlayerError(cb: (guildId: string, error: Error) => void): () => void {
    this.onPlayerErrorCallbacks.push(cb);
    return () => { this.onPlayerErrorCallbacks = this.onPlayerErrorCallbacks.filter(f => f !== cb); };
  }

  private emitTrackStart(event: PlayerEvent): void {
    this.onTrackStartCallbacks.forEach(cb => cb(event));
  }

  private emitTrackEnd(event: PlayerEvent, reason: TrackEndReason): void {
    this.onTrackEndCallbacks.forEach(cb => cb(event, reason));
  }

  private emitQueueEnd(guildId: string): void {
    this.onQueueEndCallbacks.forEach(cb => cb(guildId));
  }

  private emitError(guildId: string, error: Error, track?: QueueTrack): void {
    this.onErrorCallbacks.forEach(cb => cb(guildId, error, track));
  }

  private emitPlayerError(guildId: string, error: Error): void {
    this.onPlayerErrorCallbacks.forEach(cb => cb(guildId, error));
  }

  async play(guild: Guild, track?: QueueTrack): Promise<void> {
    const guildId = guild.id;
    const state = this.queueManager.getState(guildId);

    const trackToPlay = track ?? state.queue.currentTrack ?? state.queue.nextTrack;
    if (!trackToPlay) {
      console.log(`[MusicPlayer] No hay pista para reproducir en guild ${guildId}`);
      await this.handleQueueEnd(guildId);
      return;
    }

    if (this.destroying.has(guildId)) return;

    // Primero la conexión: si falla, no es culpa de la canción y no se abre su audio
    let player = this.voiceManager.getPlayer(guildId);
    if (!player) {
      try {
        if (!state.voiceState.channelId) {
          throw new Error('No hay canal de voz para reproducir');
        }
        player = await this.voiceManager.connect(guild, state.voiceState.channelId);
      } catch (error) {
        console.error(`[MusicPlayer] Error conectando a voz en guild ${guildId}:`, error);
        this.emitError(guildId, error as Error, trackToPlay);
        await this.notify(guildId, { content: `❌ ${(error as Error).message}` });
        return;
      }
    }

    try {
      const { stream, format } = await this.musicService.openAudio(trackToPlay);

      const resource = createAudioResource(stream, {
        // Sin FFmpeg solo se puede leer WebM/Opus
        inputType: format === 'webm-opus' ? StreamType.WebmOpus : StreamType.Arbitrary,
        metadata: { track: trackToPlay },
        inlineVolume: true,
      });

      resource.volume?.setVolume(state.queue.volume);

      this.currentResources.set(guildId, resource);

      player.play(resource);
      state.setPlaybackState('playing');

      const currentIdx = state.queue.allTracks.findIndex(t => t.id === trackToPlay.id);
      if (currentIdx >= 0) {
        // Usar método público para establecer índice
        (state.queue as any).currentIndex = currentIdx;
      }

      const event: PlayerEvent = {
        type: 'trackStart',
        guildId,
        track: trackToPlay,
        timestamp: Date.now(),
      };
      this.emitTrackStart(event);

      await this.sendNowPlaying(guildId, trackToPlay);

      this.setupTrackEndListener(guildId, player, trackToPlay);

    } catch (error) {
      console.error(`[MusicPlayer] Error reproduciendo en guild ${guildId}:`, error);
      await this.handleTrackError(guildId, trackToPlay, error as Error);
    }
  }

  pause(guildId: string): boolean {
    const player = this.voiceManager.getPlayer(guildId);
    if (player && player.state.status === 'playing') {
      player.pause(true);
      this.queueManager.getState(guildId).setPlaybackState('paused');
      return true;
    }
    return false;
  }

  resume(guildId: string): boolean {
    const player = this.voiceManager.getPlayer(guildId);
    if (player && player.state.status === 'paused') {
      player.pause(false);
      this.queueManager.getState(guildId).setPlaybackState('playing');
      return true;
    }
    return false;
  }

  skip(guildId: string): boolean {
    const player = this.voiceManager.getPlayer(guildId);
    if (player && (player.state.status === 'playing' || player.state.status === 'paused' || player.state.status === 'buffering')) {
      player.stop(true);
      return true;
    }
    return false;
  }

  async stop(guildId: string): Promise<void> {
    const player = this.voiceManager.getPlayer(guildId);
    if (player) {
      player.stop(true);
    }

    const state = this.queueManager.getState(guildId);
    state.queue.clear(false);
    state.setPlaybackState('idle');
    this.currentResources.delete(guildId);

    await this.voiceManager.disconnect(guildId);
  }

  setVolume(guildId: string, volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    const state = this.queueManager.getState(guildId);
    state.queue.setVolume(clamped);

    const resource = this.currentResources.get(guildId);
    resource?.volume?.setVolume(clamped);
  }

  setLoopMode(guildId: string, mode: 'off' | 'track' | 'queue'): void {
    this.queueManager.getState(guildId).queue.setLoopMode(mode);
  }

  getNowPlaying(guildId: string): { track: QueueTrack | null; progress: number; duration: number } | null {
    const state = this.queueManager.getState(guildId);
    const track = state.queue.currentTrack;
    if (!track) return null;

    const resource = this.currentResources.get(guildId);
    const progress = resource?.playbackDuration ?? 0;

    return { track, progress, duration: track.duration * 1000 };
  }

  private setupTrackEndListener(guildId: string, player: AudioPlayer, track: QueueTrack): void {
    const onEnd = async (_oldState: unknown, reason: TrackEndReason) => {
      player.off('idle', onEnd);
      player.off('error', onError);

      if (this.destroying.has(guildId)) return;

      const state = this.queueManager.getState(guildId);
      const currentTrack = state.queue.currentTrack;

      const event: PlayerEvent = {
        type: 'trackEnd',
        guildId,
        track: currentTrack ?? undefined,
        timestamp: Date.now(),
      };
      this.emitTrackEnd(event, reason);

      switch (reason) {
        case 'finished':
        case 'skip':
          await this.playNext(guildId);
          break;
        case 'error':
          await this.playNext(guildId);
          break;
        case 'stop':
        case 'queueEnd':
          await this.handleQueueEnd(guildId);
          break;
      }
    };

    const onError = (error: Error) => {
      player.off('idle', onEnd);
      this.emitPlayerError(guildId, error);
      this.handleTrackError(guildId, track, error);
    };

    player.once('idle', onEnd);
    player.once('error', onError);
  }

  private async playNext(guildId: string): Promise<void> {
    const state = this.queueManager.getState(guildId);
    const nextTrack = state.queue.next();

    if (nextTrack) {
      await this.play(await this.getGuild(guildId), nextTrack);
    } else {
      await this.handleQueueEnd(guildId);
    }
  }

  private async handleQueueEnd(guildId: string): Promise<void> {
    const state = this.queueManager.getState(guildId);
    state.setPlaybackState('idle');
    this.currentResources.delete(guildId);

    const event: PlayerEvent = {
      type: 'queueEnd',
      guildId,
      timestamp: Date.now(),
    };
    this.emitQueueEnd(guildId);
  }

  private async handleTrackError(guildId: string, track: QueueTrack | undefined, error: Error): Promise<void> {
    const musicError = toMusicError(error);
    this.emitError(guildId, musicError, track);
    console.error(`[MusicPlayer] Error (${musicError.category}) en pista guild ${guildId}:`, error);
    if (musicError.category === 'cookies') {
      console.warn('[MusicPlayer] Las cookies parecen caducadas: exporta unas nuevas');
    }
    const title = track ? ` **${track.title}**` : '';
    await this.notify(guildId, { content: `❌ No se pudo reproducir${title}: ${musicError.message}` });
  }

  private async sendNowPlaying(guildId: string, track: QueueTrack): Promise<void> {
    const state = this.queueManager.getState(guildId);
    await this.notify(guildId, { embeds: [this.buildNowPlayingEmbed(track, state.queue)] });
  }

  /** Envía un mensaje al canal de texto del servidor, si se conoce */
  private async notify(guildId: string, message: { content?: string; embeds?: object[] }): Promise<void> {
    const state = this.queueManager.getState(guildId);
    const channelId = state.textChannelId ?? this.defaultNotifyChannel(guildId);

    if (!channelId) return;

    try {
      const channel = await this.getChannel(channelId);
      if (!channel?.isTextBased()) return;

      await channel.send(message);
    } catch (error) {
      console.debug(`[MusicPlayer] No se pudo enviar el mensaje en guild ${guildId}:`, error);
    }
  }

  private buildNowPlayingEmbed(track: QueueTrack, queue: ReturnType<QueueManager['getQueue']>): object {
    const sourceLabel = track.source === 'youtube_music' ? '🎵 YouTube Music' :
                       track.source === 'youtube' ? '▶️ YouTube' :
                       track.source === 'spotify' ? '🟢 Spotify' :
                       track.source === 'soundcloud' ? '🟠 SoundCloud' : '❓';

    return {
      color: 0x1DB954,
      title: '🎶 Reproduciendo ahora',
      description: `**[${track.title}](${track.url})**\n${track.author}`,
      thumbnail: track.thumbnail ? { url: track.thumbnail } : undefined,
      fields: [
        { name: '⏱️ Duración', value: formatDuration(track.duration * 1000), inline: true },
        { name: '🔊 Volumen', value: `${Math.round(queue.volume * 100)}%`, inline: true },
        { name: '🔁 Bucle', value: queue.loopMode === 'off' ? 'Apagado' : queue.loopMode === 'track' ? 'Pista' : 'Cola', inline: true },
        { name: '📋 Cola', value: `${queue.length} pista(s)`, inline: true },
        { name: '🎵 Fuente', value: sourceLabel, inline: true },
        { name: '👤 Pedida por', value: `<@${track.requestedBy}>`, inline: true },
      ],
      footer: { text: `ID: ${track.id.slice(0, 8)}` },
      timestamp: new Date().toISOString(),
    };
  }

  private async getGuild(guildId: string): Promise<Guild> {
    const client = this.voiceManager.getConnection(guildId);
    // This is a workaround - in practice this should be injected
    throw new Error('getGuild not implemented - should be injected from client');
  }

  private async getChannel(channelId: string): Promise<TextChannel | null> {
    throw new Error('getChannel not implemented - should be injected from client');
  }

  async destroy(guildId: string): Promise<void> {
    this.destroying.add(guildId);
    await this.stop(guildId);
    this.destroying.delete(guildId);
  }

  async destroyAll(): Promise<void> {
    for (const guildId of this.queueManager.getAllStates().keys()) {
      await this.destroy(guildId);
    }
  }
}