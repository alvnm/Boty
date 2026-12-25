// ===== SERVICIO DE MÚSICA (ÚNICO PUNTO QUE CONOCE @distube/ytdl-core) =====
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Readable } from 'node:stream';
import {
  chooseFormat,
  parsePlaylistId,
  parseVideoId,
  SearchType,
  Ytdl,
  YtdlError,
  type VideoFormat,
  type YtdlErrorCode,
  type YtdlOptions,
} from '@distube/ytdl-core';
import { createTrack } from '@/structures/Track.js';
import type { QueueTrack } from '@/types';

/** Lo que el servicio usa del cliente de YouTube (permite simularlo en pruebas) */
export type YoutubeClient = Pick<Ytdl, 'search' | 'getInfo' | 'getPlaylist' | 'download'>;

/** `webm-opus` se puede enviar a Discord tal cual; `other` necesita FFmpeg */
export type AudioFormatKind = 'webm-opus' | 'other';

export interface TrackAudio {
  stream: Readable;
  format: AudioFormatKind;
}

/** Categorías del PRD; el reproductor decide con ellas sin conocer la librería */
export type MusicErrorCategory = 'temporal' | 'definitivo' | 'edad' | 'bloqueo' | 'cookies';

const USER_MESSAGES: Record<MusicErrorCategory, string> = {
  temporal: 'Hubo un fallo temporal al hablar con YouTube. Inténtalo de nuevo.',
  definitivo: 'El video no está disponible (privado, borrado, bloqueado o sin audio).',
  edad: 'El video tiene restricción de edad; harían falta cookies de una cuenta verificada.',
  bloqueo: 'YouTube está limitando las peticiones del bot. Inténtalo más tarde.',
  cookies: 'YouTube considera cerrada la sesión de las cookies configuradas.',
};

// Códigos de `YtdlErrorCode` (dist/errors.js). Lo que no esté aquí es temporal.
const CATEGORIES: Partial<Record<YtdlErrorCode, MusicErrorCategory>> = {
  NOT_FOUND: 'definitivo',
  PRIVATE: 'definitivo',
  REGION_BLOCKED: 'definitivo',
  MEMBERS_ONLY: 'definitivo',
  PREMIUM_ONLY: 'definitivo',
  NOT_STARTED: 'definitivo',
  NO_FORMAT: 'definitivo',
  INVALID_URL: 'definitivo',
  AGE_RESTRICTED: 'edad',
  BOT_CHECK: 'bloqueo',
  RATE_LIMITED: 'bloqueo',
  AUTH_FAILED: 'cookies',
};

/** Error con un mensaje apto para mostrar en Discord; el original queda en `cause` */
export class MusicError extends Error {
  override readonly name = 'MusicError';

  constructor(readonly category: MusicErrorCategory, options?: ErrorOptions, message = USER_MESSAGES[category]) {
    super(message, options);
  }
}

export function toMusicError(error: unknown): MusicError {
  if (error instanceof MusicError) return error;
  const category = YtdlError.is(error) ? CATEGORIES[error.code] : undefined;
  return new MusicError(category ?? 'temporal', { cause: error });
}

const UNSUPPORTED_URL =
  'URL no admitida: solo videos y playlists de YouTube y YouTube Music.';
const UNAVAILABLE_PLAYLIST = 'No se pudo abrir la playlist (privada, borrada o inexistente).';

export interface MusicServiceOptions {
  /** `name=value; ...` o el contenido de un export Netscape; tiene prioridad sobre el archivo */
  cookies?: string;
  cookiesFile?: string;
  createClient?: (options: YtdlOptions) => YoutubeClient;
  fetch?: typeof fetch;
}

export interface IMusicService {
  initialize(): Promise<void>;
  search(query: string, requestedBy: string, limit?: number): Promise<QueueTrack[]>;
  /** Un video, o todas las canciones si es la página de una playlist */
  resolveUrl(url: string, requestedBy: string): Promise<QueueTrack[]>;
  openAudio(track: QueueTrack): Promise<TrackAudio>;
}

export class YTMusicService implements IMusicService {
  private client?: YoutubeClient;

  constructor(private readonly options: MusicServiceOptions = {}) {}

  async initialize(): Promise<void> {
    this.getClient();
  }

  /** Busca canciones en YouTube Music y, si no hay o falla, videos en YouTube */
  async search(query: string, requestedBy: string, limit = 5): Promise<QueueTrack[]> {
    const client = this.getClient();
    try {
      const songs = await client.search(query, { type: SearchType.Song, limit });
      if (songs.length > 0) return songs.map((song) => toTrack(song, 'youtube_music', requestedBy));
    } catch (error) {
      console.warn('[MusicService] Falló la búsqueda en YouTube Music, se usa YouTube:', errorMessage(error));
    }

    try {
      const videos = await client.search(query, { type: SearchType.Video, limit });
      return videos.map((video) => toTrack(video, 'youtube', requestedBy));
    } catch (error) {
      throw toMusicError(error);
    }
  }

  /** Metadatos a partir de una URL; un video con `list=` es solo ese video */
  async resolveUrl(url: string, requestedBy: string): Promise<QueueTrack[]> {
    const kind = urlKind(url);
    if (!kind) throw new MusicError('definitivo', undefined, UNSUPPORTED_URL);

    const source = url.includes('music.youtube.com') ? 'youtube_music' : 'youtube';
    try {
      if (kind === 'playlist') {
        const { videos } = await this.getClient().getPlaylist(url);
        return videos.map((video) => toTrack(video, source, requestedBy));
      }
      const { videoDetails } = await this.getClient().getInfo(url);
      return [toTrack(videoDetails, source, requestedBy)];
    } catch (error) {
      const musicError = toMusicError(error);
      if (kind === 'playlist' && musicError.category === 'definitivo') {
        throw new MusicError('definitivo', { cause: error }, UNAVAILABLE_PLAYLIST);
      }
      throw musicError;
    }
  }

  /** Abre el audio de una pista e indica su formato */
  async openAudio(track: QueueTrack): Promise<TrackAudio> {
    try {
      const client = this.getClient();
      const info = await client.getInfo(track.url);
      const format = chooseFormat(info.formats, {
        quality: 'highestaudio',
        // En orden de preferencia: WebM/Opus, cualquier solo audio y, en último caso, audio con video
        filter: [isWebmOpus, { hasAudio: true, hasVideo: false }, { hasAudio: true }],
      });

      const stream = client.download(info, { format });
      // Se espera al primer dato para que los fallos de apertura lleguen aquí como rechazo
      await once(stream, 'readable');
      stream.on('error', () => {}); // evita un error sin capturar antes de que el reproductor escuche

      return { stream, format: isWebmOpus(format) ? 'webm-opus' : 'other' };
    } catch (error) {
      throw toMusicError(error);
    }
  }

  private getClient(): YoutubeClient {
    this.client ??= this.createClient();
    return this.client;
  }

  private createClient(): YoutubeClient {
    const create = this.options.createClient ?? ((options: YtdlOptions) => new Ytdl(options));
    const baseFetch = this.options.fetch;
    const anonymous = () => create(baseFetch ? { fetch: baseFetch } : {});

    const cookie = loadCookie(this.options);
    if (!cookie) return anonymous();

    try {
      const client = create({ cookie, fetch: withSearchCookie(cookie, baseFetch ?? fetch) });
      console.log('[MusicService] Cookies de YouTube aplicadas');
      return client;
    } catch {
      // No se muestra el error: podría arrastrar datos de la cookie
      console.warn('[MusicService] Las cookies no son de una sesión iniciada (falta SAPISID); se sigue sin ellas');
      return anonymous();
    }
  }
}

/** Qué pide una URL; `undefined` si no es un video ni la página de una playlist */
function urlKind(url: string): 'video' | 'playlist' | undefined {
  const parsed = URL.parse(/^https?:\/\//i.test(url) ? url : `https://${url}`);
  if (!parsed) return undefined;

  // Las funciones de la librería comprueban además que el dominio sea de YouTube
  if (parsed.pathname === '/playlist') return parsePlaylistId(url) ? 'playlist' : undefined;
  if (parseVideoId(url)) return 'video';
  // El directo de un canal no lleva el ID en la URL, pero `getInfo` lo admite
  const channelLive = /^\/(@[^/]+|(channel|c|user)\/[^/]+)\/live\/?$/.test(parsed.pathname);
  return channelLive && /(^|\.)youtube\.com$/.test(parsed.hostname) ? 'video' : undefined;
}

/** Devuelve las cookies configuradas como cabecera `name=value; ...` */
function loadCookie({ cookies, cookiesFile }: MusicServiceOptions): string | undefined {
  let text = cookies?.trim();
  if (!text && cookiesFile) {
    try {
      text = readFileSync(resolve(cookiesFile), 'utf-8').trim();
    } catch {
      console.warn(`[MusicService] No se pudo leer el archivo de cookies ${cookiesFile}; se sigue sin cookies`);
      return undefined;
    }
  }
  if (!text) return undefined;

  const header = toCookieHeader(text);
  if (!header) console.warn('[MusicService] Las cookies configuradas no son válidas; se sigue sin ellas');
  return header || undefined;
}

function toCookieHeader(text: string): string {
  const pairs = new Map<string, string>();
  const netscape = text.includes('\t');

  for (const raw of text.split(/\r?\n/)) {
    // curl marca las cookies HttpOnly con este prefijo; no son comentarios
    const line = raw.startsWith('#HttpOnly_') ? raw.slice('#HttpOnly_'.length) : raw;
    if (line.startsWith('#') || !line.trim()) continue;

    if (netscape) {
      const [domain, , , , , name, value] = line.split('\t');
      const host = domain.replace(/^\./, '');
      if (name && value !== undefined && (host === 'youtube.com' || host.endsWith('.youtube.com'))) {
        pairs.set(name, value.trim());
      }
    } else {
      for (const part of line.split(';')) {
        const eq = part.indexOf('=');
        if (eq > 0) pairs.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
      }
    }
  }

  return [...pairs].map(([name, value]) => `${name}=${value}`).join('; ');
}

/**
 * ytdl-core usa las cookies en metadatos y streaming, pero nunca en las búsquedas.
 * Este `fetch` se las añade a las búsquedas y, si YouTube las rechaza, repite sin ellas.
 */
function withSearchCookie(cookie: string, baseFetch: typeof fetch): typeof fetch {
  const sapisid = /(?:^|; )(?:SAPISID|__Secure-3PAPISID)=([^;]+)/.exec(cookie)?.[1];

  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.pathname !== '/youtubei/v1/search' || !sapisid) return baseFetch(input, init);

    const timestamp = Math.round(Date.now() / 1000);
    const hash = createHash('sha1').update(`${timestamp} ${sapisid} ${url.origin}`).digest('hex');
    const headers = new Headers(init?.headers);
    headers.set('Cookie', cookie);
    headers.set('Authorization', `SAPISIDHASH ${timestamp}_${hash}`);
    headers.set('X-Origin', url.origin);
    headers.set('X-Goog-AuthUser', '0');

    const response = await baseFetch(input, { ...init, headers });
    if (response.status !== 401 && response.status !== 403) return response;

    console.warn('[MusicService] YouTube rechazó las cookies en la búsqueda; puede que hayan caducado');
    return baseFetch(input, init);
  };
}

function isWebmOpus(format: Pick<VideoFormat, 'hasAudio' | 'hasVideo' | 'isLive' | 'container' | 'audioCodec'>): boolean {
  return format.hasAudio && !format.hasVideo && !format.isLive && format.container === 'webm' && format.audioCodec === 'opus';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface VideoData {
  id: string;
  title: string;
  author: { name?: string };
  lengthSeconds: number | undefined;
  thumbnails: readonly { url: string }[];
  isLive: boolean;
}

function toTrack(video: VideoData, source: 'youtube' | 'youtube_music', requestedBy: string): QueueTrack {
  const host = source === 'youtube_music' ? 'music.youtube.com' : 'www.youtube.com';
  return createTrack({
    title: video.title,
    author: video.author.name ?? 'Artista desconocido',
    duration: video.lengthSeconds ?? 0,
    thumbnail: video.thumbnails.at(-1)?.url,
    url: `https://${host}/watch?v=${video.id}`,
    source,
    requestedBy,
    requestedAt: Date.now(),
    raw: { videoId: video.id, isLive: video.isLive },
  });
}
