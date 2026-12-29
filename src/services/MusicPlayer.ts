// ===== REPRODUCTOR PRINCIPAL (ORQUESTADOR) =====
import {
  AudioPlayerStatus,
  createAudioResource,
  StreamType,
  type AudioPlayer,
  type AudioResource,
} from '@discordjs/voice';
import type { Guild, TextChannel } from 'discord.js';
import type { LoopMode, QueueTrack } from '@/types';
import type { Queue } from '@/structures/Queue.js';
import type { QueueManager } from './QueueManager.js';
import type { VoiceConnectionManager } from './VoiceConnectionManager.js';
import { Presence, type Activity } from './Presence.js';
import {
  MusicError,
  toMusicError,
  type IMusicService,
  type ResolvedTracks,
  type TrackAudio,
} from './YTMusicService.js';
import { formatTrackDuration } from '@/utils/format.js';

export interface MusicPlayerOptions {
  queueManager: QueueManager;
  voiceManager: VoiceConnectionManager;
  musicService: IMusicService;
  getChannel: (channelId: string) => Promise<TextChannel | null>;
  /** ¿Hay alguna persona en ese canal de voz? */
  hasListeners: (channelId: string) => boolean;
  /** Margen sin nada sonando antes de salir */
  idleTimeoutMs?: number;
  /** Azar de /shuffle, en [0, 1) */
  random?: () => number;
}

export type AddResult =
  /**
   * `track` es la primera que entró y `position` la suya en /queue (0 es la actual).
   * `added` puede ser menor que `total` si no cabían todas. Con `hasMore`, la lista no se leyó
   * entera: `total` son solo las leídas y quedaron canciones fuera.
   */
  | { status: 'added'; track: QueueTrack; position: number; added: number; total: number; hasMore?: boolean }
  | { status: 'full' | 'not-found' | 'cancelled' };

/** Por qué se cierra una sesión */
export type CloseReason = 'stop' | 'idle' | 'empty-channel' | 'kicked' | 'connection-lost' | 'shutdown';

/** Aviso al canal de texto según el motivo; sin entrada, se cierra en silencio */
const CLOSE_NOTICES: Partial<Record<CloseReason, string>> = {
  'connection-lost':
    '❌ Perdí la conexión de voz y no pude recuperarla. He salido y vaciado la cola; ' +
    'usa `/play` para volver a empezar.',
};

/** Con cuánto tiempo de sobra se abre el audio de la siguiente canción */
const PREPARE_LEAD_MS = 30_000;
/** Espera antes del único reintento de un fallo temporal */
const RETRY_DELAY_MS = 2_000;
/** Canciones fallidas seguidas con las que se detiene la reproducción */
const MAX_FAILURES = 3;

type Notice = { content?: string; embeds?: object[] };

/** Un intento de sonar; su identidad permite ignorar avisos y cargas atrasados */
interface Playback {
  resource?: AudioResource;
  detach?: () => void;
  /** Este intento ya es el reintento: si falla, la canción se salta */
  isRetry?: boolean;
  /** Mientras exista, el intento está esperando para empezar */
  retryTimer?: ReturnType<typeof setTimeout>;
}

/** Lo que dura desde el primer /play hasta el cierre: al borrarla, todo lo pendiente queda obsoleto */
interface Session {
  guild?: Guild;
  playback?: Playback;
  /** Pausa, reanuda o cierra según quién escucha y qué suena */
  presence: Presence;
  connecting?: Promise<AudioPlayer>;
  /** Cadena que mantiene las peticiones de añadir en su orden de llegada */
  adding: Promise<unknown>;
  pendingAdds: number;
  /** Canciones fallidas seguidas */
  failures: number;
  /** YouTube bloqueó una petición: no se pide nada más hasta que alguien use /resume o /skip */
  blocked?: MusicError;
  /** `audio` es `null` si la preparación falló */
  prepared?: { trackId: string; audio: Promise<TrackAudio | null> };
  prepareTimer?: ReturnType<typeof setTimeout>;
}

/**
 * Orquesta la reproducción: cola, conexión, audio y avisos.
 *
 * Los cambios de cola y de reproducción de un servidor son síncronos, así que no se
 * intercalan. Lo lento (buscar, conectar, abrir audio) va fuera y, al terminar,
 * comprueba que siga siendo vigente; así /skip y /stop nunca esperan a una carga.
 */
export class MusicPlayer {
  private readonly queueManager: QueueManager;
  private readonly voiceManager: VoiceConnectionManager;
  private readonly musicService: IMusicService;
  private readonly getChannel: MusicPlayerOptions['getChannel'];
  private readonly hasListeners: MusicPlayerOptions['hasListeners'];
  private readonly idleTimeoutMs: number;
  private readonly random: () => number;
  private readonly sessions = new Map<string, Session>();

  constructor(options: MusicPlayerOptions) {
    this.queueManager = options.queueManager;
    this.voiceManager = options.voiceManager;
    this.musicService = options.musicService;
    this.getChannel = options.getChannel;
    this.hasListeners = options.hasListeners;
    this.idleTimeoutMs = options.idleTimeoutMs ?? 300_000;
    this.random = options.random ?? Math.random;
  }

  /**
   * Resuelve una petición y añade sus canciones, en su orden. Las búsquedas van en
   * paralelo, pero entran en la cola en el orden en que se pidieron.
   */
  add(guild: Guild, resolve: () => Promise<ResolvedTracks>, { next = false } = {}): Promise<AddResult> {
    const guildId = guild.id;
    const session = this.session(guildId);
    session.guild = guild;
    session.pendingAdds++;
    this.syncPresence(guildId);

    const resolved = timed('buscar', resolve);
    resolved.catch(() => {}); // se atiende al llegar su turno

    const result = session.adding
      .then(async (): Promise<AddResult> => {
        const tracks = await resolved;
        if (this.sessions.get(guildId) !== session) return { status: 'cancelled' };
        const [track] = tracks;
        if (!track) return { status: 'not-found' };

        const queue = this.queueManager.getQueue(guildId);
        const added = next ? queue.insertNext(tracks) : queue.add(tracks);
        if (added === 0) return { status: 'full' };

        this.syncPreparation(guildId);
        const position = queue.upcoming.findIndex((t) => t.id === track.id) + 1;
        return { status: 'added', track, position, added, total: tracks.length, hasMore: tracks.hasMore };
      })
      .finally(() => {
        session.pendingAdds--;
        this.syncPresence(guildId);
      });

    session.adding = result.catch(() => {});
    return result;
  }

  /** ¿Hay alguna petición de añadir todavía sin resolver? */
  isBusy(guildId: string): boolean {
    return (this.sessions.get(guildId)?.pendingAdds ?? 0) > 0;
  }

  /** ¿Está parada a la espera de /resume porque YouTube bloqueó una petición? */
  isStoppedByBlock(guildId: string): boolean {
    const session = this.sessions.get(guildId);
    return !!session?.blocked && !session.playback;
  }

  /** Empieza la canción actual si no hay ya una sonando o cargando, ni un bloqueo */
  async play(guild: Guild): Promise<void> {
    const session = this.session(guild.id);
    session.guild = guild;
    if (!session.playback && !session.blocked) await this.load(guild.id, session);
  }

  /**
   * Pasa a la siguiente o a `position` (1 = siguiente) sin esperar a que cargue.
   * Devuelve `null`, sin alterar nada, si no hay actual o la posición no existe.
   */
  skip(guildId: string, position?: number): { current: QueueTrack | null } | null {
    const queue = this.queueManager.getQueue(guildId);
    if (!queue.current) return null;
    const wasPlaying = (this.sessions.get(guildId)?.playback?.resource?.playbackDuration ?? 0) > 0;

    if (position === undefined) queue.advance('skip');
    else if (!queue.jumpTo(position)) return null;

    const session = this.session(guildId);
    // Una canción que sonaba y se salta ha terminado sin error
    if (wasPlaying) session.failures = 0;
    // Saltar es pedir que suene otra: se vuelve a intentar pese al bloqueo
    session.blocked = undefined;
    this.halt(guildId, session);
    this.loadInBackground(guildId, session);
    return { current: queue.current };
  }

  /**
   * Quita la pendiente de esa posición (1 = siguiente) y la devuelve; `null` si no existe.
   * Un bloqueo pendiente se mantiene aunque se quite la canción que lo destapó: es de
   * YouTube, no de ella.
   */
  remove(guildId: string, position: number): QueueTrack | null {
    const removed = this.queueManager.getQueue(guildId).removeAt(position);
    if (removed) this.syncPreparation(guildId);
    return removed;
  }

  /** Baraja las pendientes y devuelve cuántas son */
  shuffle(guildId: string): number {
    const queue = this.queueManager.getQueue(guildId);
    queue.shuffle(this.random);
    this.syncPreparation(guildId);
    return queue.length;
  }

  /** Quita las pendientes y devuelve cuántas eran */
  clear(guildId: string): number {
    const removed = this.queueManager.getQueue(guildId).clearUpcoming();
    this.syncPreparation(guildId);
    return removed;
  }

  /** Pausa pedida por una persona: aunque ya hubiera pausado el bot, deja de reanudarse sola */
  pause(guildId: string): boolean {
    this.sessions.get(guildId)?.presence.takeOver();
    const paused = this.pausePlayer(guildId);
    this.syncPresence(guildId);
    return paused;
  }

  /**
   * Quita la pausa o, si no hay nada sonando ni cargando, empieza la actual
   * (tras la parada por fallos o por bloqueo). En ambos casos reinicia el contador de fallos.
   */
  resume(guildId: string): boolean {
    const session = this.sessions.get(guildId);
    session?.presence.takeOver();
    if (this.unpausePlayer(guildId)) {
      this.syncPresence(guildId);
    } else if (session && !session.playback && this.queueManager.getQueue(guildId).current) {
      session.blocked = undefined;
      this.loadInBackground(guildId, session);
    } else {
      return false;
    }
    if (session) session.failures = 0;
    return true;
  }

  /**
   * Único camino de cierre de una sesión: corta el audio, desconecta, cancela los
   * temporizadores y olvida cola, volumen y bucle. Cerrar lo ya cerrado no hace nada.
   */
  async close(guildId: string, reason: CloseReason): Promise<void> {
    const session = this.sessions.get(guildId);
    this.sessions.delete(guildId);
    if (session) {
      session.presence.close();
      this.discardPrepared(session);
      this.halt(guildId, session);
    }

    // Se lee antes de borrar el estado, que es donde está el canal de texto
    const textChannelId = this.queueManager.hasState(guildId)
      ? this.queueManager.getState(guildId).textChannelId
      : undefined;
    this.queueManager.deleteState(guildId);

    await this.voiceManager.disconnect(guildId);

    const content = CLOSE_NOTICES[reason];
    if (content) await this.send(guildId, textChannelId, { content });
  }

  async closeAll(reason: CloseReason): Promise<void> {
    for (const guildId of this.queueManager.getAllStates().keys()) {
      try {
        await this.close(guildId, reason);
      } catch (error) {
        console.error(`[MusicPlayer] Error cerrando la sesión de guild ${guildId}:`, error);
      }
    }
  }

  /**
   * Cuenta a la presencia cómo está la sesión. Se llama tras cada cambio de
   * reproducción y desde fuera cuando alguien entra, sale o se mueve el bot.
   */
  syncPresence(guildId: string): void {
    const session = this.sessions.get(guildId);
    if (!session) return;
    const { voiceState, playbackState } = this.queueManager.getState(guildId);
    const { channelId } = voiceState;

    let activity: Activity = 'idle';
    if (session.playback?.resource) activity = playbackState === 'paused' ? 'paused' : 'playing';
    else if (session.playback || session.pendingAdds > 0) activity = 'loading';

    session.presence.update({
      // Durante un corte el reproductor sigue ahí; antes de conectar, no
      inChannel: !!this.voiceManager.getPlayer(guildId) && !!channelId,
      listeners: !!channelId && this.hasListeners(channelId),
      activity,
    });
  }

  private pausePlayer(guildId: string): boolean {
    if (!this.voiceManager.getPlayer(guildId)?.pause(true)) return false;
    this.queueManager.getState(guildId).setPlaybackState('paused');
    return true;
  }

  private unpausePlayer(guildId: string): boolean {
    if (!this.voiceManager.getPlayer(guildId)?.unpause()) return false;
    this.queueManager.getState(guildId).setPlaybackState('playing');
    return true;
  }

  setVolume(guildId: string, volume: number): void {
    const queue = this.queueManager.getQueue(guildId);
    queue.setVolume(volume);
    this.sessions.get(guildId)?.playback?.resource?.volume?.setVolume(queue.volume);
  }

  setLoopMode(guildId: string, mode: LoopMode): void {
    this.queueManager.getQueue(guildId).setLoopMode(mode);
    this.syncPreparation(guildId);
  }

  getNowPlaying(guildId: string): { track: QueueTrack; progress: number; duration: number } | null {
    const track = this.queueManager.getQueue(guildId).current;
    if (!track) return null;

    const progress = this.sessions.get(guildId)?.playback?.resource?.playbackDuration ?? 0;
    return { track, progress, duration: track.duration * 1000 };
  }

  // ===== CARGA Y FIN DE UNA CANCIÓN =====

  private async load(guildId: string, session: Session, { isRetry = false } = {}): Promise<void> {
    const state = this.queueManager.getState(guildId);
    const track = state.queue.current;
    if (!track) {
      this.discardPrepared(session);
      // Sin nada que conservar, lo siguiente que se pida puede intentarse
      session.blocked = undefined;
      state.setPlaybackState('idle');
      this.syncPresence(guildId);
      return;
    }

    const playback: Playback = { isRetry };
    session.playback = playback;
    this.syncPresence(guildId);
    const since = Date.now();

    // Al avanzar con un bloqueo pendiente no se pide el audio: se falla sin tocar YouTube
    const [voice, audio] = await Promise.allSettled([
      this.connect(guildId, session),
      session.blocked ? Promise.reject(session.blocked) : this.takeAudio(session, track),
    ]);
    const discardAudio = () => {
      if (audio.status === 'fulfilled') audio.value.stream.destroy();
    };

    if (this.sessions.get(guildId) !== session || session.playback !== playback) {
      discardAudio();
      // Si /stop llegó mientras se conectaba, el bot no debe quedarse en el canal
      if (voice.status === 'fulfilled' && !this.sessions.has(guildId)) await this.voiceManager.disconnect(guildId);
      return;
    }

    // Un fallo de conexión no es culpa de la canción: se queda como actual
    if (voice.status === 'rejected') {
      discardAudio();
      session.playback = undefined;
      state.setPlaybackState('idle');
      console.error(`[MusicPlayer] Error conectando a voz en guild ${guildId}:`, voice.reason);
      await this.notify(guildId, { content: `❌ ${(voice.reason as Error).message}` });
      return;
    }

    try {
      if (audio.status === 'rejected') throw audio.reason;
      this.start(guildId, session, playback, voice.value, track, audio.value, since);
    } catch (error) {
      discardAudio();
      await this.fail(guildId, session, playback, track, error);
    }
  }

  private start(
    guildId: string,
    session: Session,
    playback: Playback,
    player: AudioPlayer,
    track: QueueTrack,
    { stream, format }: TrackAudio,
    since: number,
  ): void {
    const state = this.queueManager.getState(guildId);
    const resource = createAudioResource(stream, {
      // Sin FFmpeg solo se puede leer WebM/Opus
      inputType: format === 'webm-opus' ? StreamType.WebmOpus : StreamType.Arbitrary,
      metadata: { track },
      inlineVolume: true,
    });
    resource.volume?.setVolume(state.queue.volume);
    playback.resource = resource;

    const sentAt = Date.now();
    let started = false;
    // También al recuperarse de un corte, que es cuando vuelve a poderse pausar
    const onPlaying = () => {
      if (!started) {
        console.log(`[Tiempos] empezar a sonar: ${Date.now() - sentAt} ms (${Date.now() - since} ms en total)`);
      }
      started = true;
      this.syncPresence(guildId);
    };
    const onIdle = () => {
      if (session.playback !== playback) return;
      // El reproductor también queda en reposo si el audio llega vacío o tras un parón largo
      const failure = playbackFailure(resource);
      if (failure) {
        void this.fail(guildId, session, playback, track, new MusicError('temporal', undefined, failure));
        return;
      }
      this.release(session);
      session.failures = 0;
      state.queue.advance('finished');
      this.loadInBackground(guildId, session);
    };
    const onError = (error: Error) => {
      if (session.playback !== playback) return;
      void this.fail(guildId, session, playback, track, error);
    };

    playback.detach = () => {
      player.off(AudioPlayerStatus.Playing, onPlaying);
      player.off('idle', onIdle);
      player.off('error', onError);
    };
    player.on(AudioPlayerStatus.Playing, onPlaying);
    player.once('idle', onIdle);
    player.once('error', onError);

    state.setPlaybackState('playing');
    player.play(resource);
    this.syncPresence(guildId);

    void this.notify(guildId, { embeds: [this.buildNowPlayingEmbed(track, state.queue)] });
    this.syncPreparation(guildId);
  }

  /**
   * Con un bloqueo se detiene y conserva la canción. Un fallo temporal se reintenta una
   * vez, desde el principio. En cualquier otro caso avisa de que la canción falló y pasa
   * a la siguiente.
   */
  private async fail(
    guildId: string,
    session: Session,
    playback: Playback,
    track: QueueTrack,
    error: unknown,
  ): Promise<void> {
    if (session.playback !== playback) return;
    this.release(session);

    const musicError = toMusicError(error);
    console.error(`[MusicPlayer] Error (${musicError.category}) en pista guild ${guildId}:`, error);
    if (musicError.category === 'bloqueo') {
      session.blocked = musicError;
      await this.holdBlocked(guildId, session, track, musicError);
      return;
    }
    if (musicError.category === 'temporal' && !playback.isRetry) {
      this.retryLater(guildId, session);
      return;
    }
    const queue = this.queueManager.getQueue(guildId);
    queue.advance('error');
    // Sin nada más que sonar no hay nada que detener: la cola simplemente termina
    const giveUp = ++session.failures >= MAX_FAILURES && queue.current !== null;
    if (musicError.category === 'cookies') {
      console.warn('[MusicPlayer] Las cookies parecen caducadas: exporta unas nuevas');
    }
    let content = `❌ No se pudo reproducir **${track.title}**: ${musicError.message}`;

    if (giveUp) {
      this.discardPrepared(session);
      this.queueManager.getState(guildId).setPlaybackState('idle');
      this.syncPresence(guildId);
      content +=
        `\n⏹️ Han fallado ${MAX_FAILURES} canciones seguidas y me detengo. ` +
        `La cola se conserva (${queue.length + 1} canción(es)): usa \`/resume\` para continuar.`;
    } else {
      this.loadInBackground(guildId, session);
    }

    await this.notify(guildId, { content });
  }

  /**
   * Parada por bloqueo: cada salto sería otra petición a YouTube, así que la canción se
   * queda como actual y no se pierde ninguna.
   */
  private async holdBlocked(guildId: string, session: Session, track: QueueTrack, error: MusicError): Promise<void> {
    this.discardPrepared(session);
    const state = this.queueManager.getState(guildId);
    state.setPlaybackState('idle');
    this.syncPresence(guildId);
    await this.notify(guildId, {
      content:
        `❌ No se pudo reproducir **${track.title}**: ${error.message}\n` +
        '⏹️ Me detengo para no empeorar el bloqueo. No se pierde ninguna canción ' +
        `(${state.queue.length + 1} en cola): espera un rato y usa \`/resume\` para continuar.`,
    });
  }

  /**
   * La espera ocupa el sitio de la reproducción en curso: /play no inicia otra
   * carga, y /skip y /stop la cancelan como a cualquier otra.
   */
  private retryLater(guildId: string, session: Session): void {
    session.playback = {
      retryTimer: setTimeout(() => this.loadInBackground(guildId, session, { isRetry: true }), RETRY_DELAY_MS),
    };
    this.syncPresence(guildId);
  }

  private loadInBackground(guildId: string, session: Session, options?: { isRetry: boolean }): void {
    this.load(guildId, session, options).catch((error) => {
      console.error(`[MusicPlayer] Error inesperado cargando en guild ${guildId}:`, error);
    });
  }

  /** Deja de atender a la reproducción en curso, sin tocar el audio */
  private release(session: Session): void {
    clearTimeout(session.prepareTimer);
    clearTimeout(session.playback?.retryTimer);
    session.playback?.detach?.();
    session.playback = undefined;
  }

  /** Corta la reproducción en curso; su aviso de fin ya no se atiende */
  private halt(guildId: string, session: Session): void {
    this.release(session);
    this.voiceManager.getPlayer(guildId)?.stop(true);
  }

  private session(guildId: string): Session {
    let session = this.sessions.get(guildId);
    if (!session) {
      const presence = new Presence({
        idleTimeoutMs: this.idleTimeoutMs,
        pause: () => this.pausePlayer(guildId),
        resume: () => this.unpausePlayer(guildId),
        leave: (reason) => {
          console.log(`[MusicPlayer] Saliendo de guild ${guildId}: ${reason}`);
          this.close(guildId, reason).catch((error) => {
            console.error(`[MusicPlayer] Error cerrando la sesión de guild ${guildId}:`, error);
          });
        },
      });
      session = { presence, adding: Promise.resolve(), pendingAdds: 0, failures: 0 };
      this.sessions.set(guildId, session);
    }
    return session;
  }

  /** Conexión actual, la que esté en curso o una nueva */
  private connect(guildId: string, session: Session): Promise<AudioPlayer> {
    const player = this.voiceManager.getPlayer(guildId);
    if (player) return Promise.resolve(player);

    session.connecting ??= timed('conectar a voz', async () => {
      const { channelId } = this.queueManager.getState(guildId).voiceState;
      if (!session.guild || !channelId) throw new Error('No hay canal de voz para reproducir');
      const connected = await this.voiceManager.connect(session.guild, channelId);
      // El canal pudo vaciarse mientras se conectaba
      this.syncPresence(guildId);
      return connected;
    }).finally(() => {
      session.connecting = undefined;
    });
    return session.connecting;
  }

  // ===== AUDIO =====

  private async openAudio(track: QueueTrack): Promise<TrackAudio> {
    const audio = await timed('abrir el audio', () => this.musicService.openAudio(track));
    // Mientras nadie lo escuche, un error del stream no debe quedar sin capturar
    audio.stream.on('error', () => {});
    return audio;
  }

  /** Usa el audio preparado si es el de `track` y sigue sano; si no, lo abre */
  private async takeAudio(session: Session, track: QueueTrack): Promise<TrackAudio> {
    const prepared = session.prepared;
    if (prepared?.trackId !== track.id) {
      this.discardPrepared(session);
      return this.openAudio(track);
    }

    session.prepared = undefined;
    const audio = await prepared.audio;
    if (audio && !audio.stream.destroyed) return audio;
    // La preparación acaba de descubrir un bloqueo: abrirlo de nuevo sería otra petición
    if (session.blocked) throw session.blocked;
    return this.openAudio(track);
  }

  /**
   * Ajusta el audio preparado a la canción que sonará después: descarta el que ya
   * no sirva y abre el nuevo cuando queda poco para que termine la actual.
   */
  private syncPreparation(guildId: string): void {
    const session = this.sessions.get(guildId);
    if (!session) return;
    clearTimeout(session.prepareTimer);

    const queue = this.queueManager.getQueue(guildId);
    const next = queue.peekNext();
    if (session.prepared && session.prepared.trackId !== next?.id) this.discardPrepared(session);

    const { current } = queue;
    const resource = session.playback?.resource;
    // Un directo no tiene final previsto
    if (
      !next ||
      session.blocked ||
      session.prepared ||
      !resource ||
      !current ||
      current.raw?.isLive ||
      current.duration <= 0
    )
      return;

    const wait = current.duration * 1000 - resource.playbackDuration - PREPARE_LEAD_MS;
    if (wait > 0) {
      // Al vencer se recalcula: el tiempo en pausa no cuenta
      session.prepareTimer = setTimeout(() => this.syncPreparation(guildId), wait);
      return;
    }

    session.prepared = {
      trackId: next.id,
      audio: this.openAudio(next).catch((error) => {
        console.warn(`[MusicPlayer] No se pudo preparar la siguiente en guild ${guildId}:`, error);
        // La actual sigue sonando; el bloqueo se atiende cuando le toque a esta
        const musicError = toMusicError(error);
        if (musicError.category === 'bloqueo') session.blocked = musicError;
        return null;
      }),
    };
  }

  private discardPrepared(session: Session): void {
    const { prepared } = session;
    session.prepared = undefined;
    void prepared?.audio.then((audio) => audio?.stream.destroy());
  }

  // ===== AVISOS =====

  /** Envía un mensaje al canal de texto del servidor, si se conoce */
  private async notify(guildId: string, message: Notice): Promise<void> {
    await this.send(guildId, this.queueManager.getState(guildId).textChannelId, message);
  }

  private async send(guildId: string, textChannelId: string | undefined, message: Notice): Promise<void> {
    if (!textChannelId) return;

    try {
      const channel = await this.getChannel(textChannelId);
      if (!channel?.isTextBased()) return;

      await channel.send(message);
    } catch (error) {
      console.debug(`[MusicPlayer] No se pudo enviar el mensaje en guild ${guildId}:`, error);
    }
  }

  private buildNowPlayingEmbed(track: QueueTrack, queue: Queue): object {
    const sourceLabel =
      track.source === 'youtube_music' ? '🎵 YouTube Music' : track.source === 'youtube' ? '▶️ YouTube' : '❓';

    return {
      color: 0x1db954,
      title: '🎶 Reproduciendo ahora',
      description: `**[${track.title}](${track.url})**\n${track.author}`,
      thumbnail: track.thumbnail ? { url: track.thumbnail } : undefined,
      fields: [
        { name: '⏱️ Duración', value: formatTrackDuration(track), inline: true },
        { name: '🔊 Volumen', value: `${Math.round(queue.volume * 100)}%`, inline: true },
        {
          name: '🔁 Bucle',
          value: queue.loopMode === 'off' ? 'Apagado' : queue.loopMode === 'track' ? 'Pista' : 'Cola',
          inline: true,
        },
        { name: '📋 Pendientes', value: `${queue.length} pista(s)`, inline: true },
        { name: '🎵 Fuente', value: sourceLabel, inline: true },
        { name: '👤 Pedida por', value: `<@${track.requestedBy}>`, inline: true },
      ],
      footer: { text: `ID: ${track.id.slice(0, 8)}` },
      timestamp: new Date().toISOString(),
    };
  }
}

/**
 * Por qué un audio que dejó de sonar no cuenta como terminado; `undefined` si terminó bien.
 * No se compara con la duración anunciada, que es aproximada.
 */
function playbackFailure({ playbackDuration, playStream }: AudioResource): string | undefined {
  // Solo cuenta datos reales, no el silencio de relleno: una canción muy corta ya suma
  if (playbackDuration === 0) return 'El audio llegó vacío.';
  // Al rendirse por falta de datos, el reproductor destruye el stream sin que haya llegado a su fin
  if (!playStream.readableEnded) return 'El audio se cortó antes de acabar.';
  return undefined;
}

/** Ejecuta un paso y deja en el log cuánto ha tardado */
async function timed<T>(step: string, run: () => Promise<T>): Promise<T> {
  const start = Date.now();
  try {
    return await run();
  } finally {
    console.log(`[Tiempos] ${step}: ${Date.now() - start} ms`);
  }
}
