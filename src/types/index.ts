// ===== TIPOS GLOBALES =====

/** Modo de bucle de la cola */
export type LoopMode = 'off' | 'track' | 'queue';

/** Estado de reproducción */
export type PlaybackState = 'idle' | 'playing' | 'paused' | 'buffering' | 'ended';

/** Fuente de la pista */
export type TrackSource = 'youtube' | 'youtube_music' | 'spotify' | 'soundcloud' | 'unknown';

/** Metadatos básicos de una pista */
export interface TrackMetadata {
  title: string;
  author: string;
  duration: number; // segundos
  thumbnail?: string;
  url: string;
  source: TrackSource;
  requestedBy: string; // userId
  requestedAt: number; // timestamp
  /** Datos extra específicos de la fuente (ej: videoId de YT) */
  raw?: Record<string, unknown>;
}

/** Pista en la cola */
export interface QueueTrack extends TrackMetadata {
  id: string; // UUID único en la cola
}

/** Configuración del bot por servidor */
export interface GuildSettings {
  volume: number; // 0.0 - 1.0
  loopMode: LoopMode;
  autoplay: boolean;
  textChannelId?: string; // canal donde enviar now-playing
}

/** Estado de la conexión de voz */
export interface VoiceState {
  connected: boolean;
  channelId?: string;
  guildId: string;
  deaf: boolean;
  mute: boolean;
  selfDeaf: boolean;
  selfMute: boolean;
}

/** Eventos del reproductor */
export type PlayerEventType =
  | 'trackStart'
  | 'trackEnd'
  | 'trackError'
  | 'queueEnd'
  | 'queueEmpty'
  | 'playerError'
  | 'voiceDisconnect'
  | 'voiceReconnecting'
  | 'voiceReconnected';

export interface PlayerEvent {
  type: PlayerEventType;
  guildId: string;
  track?: QueueTrack;
  error?: Error;
  timestamp: number;
}

/** Opciones para búsqueda */
export interface SearchOptions {
  query: string;
  source?: TrackSource;
  limit?: number;
  requestedBy: string;
}

/** Resultado de búsqueda */
export interface SearchResult {
  tracks: QueueTrack[];
  playlist?: {
    title: string;
    url: string;
    trackCount: number;
  };
}

/** Configuración validada del entorno */
export interface EnvConfig {
  DISCORD_TOKEN: string;
  DISCORD_CLIENT_ID: string;
  YTMUSIC_COOKIES?: string;
  YTMUSIC_COOKIES_FILE?: string;
  LOG_LEVEL: 'debug' | 'info' | 'warn' | 'error';
  MAX_QUEUE_SIZE: number;
  VOICE_IDLE_TIMEOUT: number;
  DEFAULT_VOLUME: number;
}