// ===== SERVICIO YOUTUBE MUSIC (WRAPPER PLAY-DL + YTDL-CORE) =====
import playdl from 'play-dl';
import { Ytdl } from '@distube/ytdl-core';
import type { SearchOptions, SearchResult, QueueTrack, TrackSource } from '@/types';
import { createTrack } from '@/structures/Track.js';
import { getConfig } from '@/config/index.js';
import { Readable } from 'stream';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/** Tipos internos simplificados (duck typing para evitar conflictos de tipos) */
interface PlayDLVideo {
  video_details: PlayDLVideoDetails;
  LiveStreamData: { isLive: boolean; dashManifestUrl: string | null; hlsManifestUrl: string | null };
  html5player: string;
  format: any[];
  related_videos: string[];
  type: 'video';
}

interface PlayDLVideoDetails {
  id: string;
  title: string;
  url: string;
  durationInSec: number;
  durationRaw: string;
  uploadedAt?: string;
  thumbnail: { url: string; width: number; height: number };
  channel: { name: string; verified: boolean; artist: boolean; id: string; url: string; icons: { url: string; width: number; height: number }[]; type: string; subscribers?: string };
  views: number;
  tags: string[];
  likes: number;
  live: boolean;
  private: boolean;
  discretionAdvised: boolean;
  music: any[];
  chapters: any[];
}

interface PlayDLPlaylist {
  title: string;
  url: string;
  total_items?: number;
  type: 'playlist';
}

interface PlayDLSearchResult {
  type: 'video' | 'playlist';
  id: string;
  title: string;
  url: string;
  durationInSec?: number;
  channel?: { name: string; id: string };
  thumbnails?: { url: string }[];
  total_items?: number;
}

/** Info de stream para ytdl-core */
interface YTDLStreamInfo {
  videoDetails: {
    title: string;
    author: string;
    lengthSeconds: string;
    thumbnails: { url: string }[];
    videoId: string;
    channelId: string;
    viewCount: string;
  };
}

/** Interfaz desacoplada para el servicio de música */
export interface IMusicService {
  initialize(): Promise<void>;
  search(options: SearchOptions): Promise<SearchResult>;
  resolveTrack(url: string, requestedBy: string): Promise<QueueTrack | null>;
  getStream(track: QueueTrack): Promise<{ stream: Readable; streamInfo: PlayDLVideoDetails }>;
  extractVideoId(url: string): string | null;
  isYTMusicUrl(url: string): boolean;
}

/**
 * Implementación usando play-dl (búsqueda/metadatos) + ytdl-core (streaming)
 * Soporta: YouTube, YouTube Music, Spotify (metadatos), SoundCloud
 */
export class YTMusicService implements IMusicService {
  private initialized = false;
  private ytdl = new Ytdl();

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const config = getConfig();

    let cookieString = config.YTMUSIC_COOKIES;

    if (!cookieString && config.YTMUSIC_COOKIES_FILE) {
      try {
        const filePath = resolve(config.YTMUSIC_COOKIES_FILE);
        cookieString = readFileSync(filePath, 'utf-8');
        console.log('[YTMusicService] Cookies cargadas desde archivo:', filePath);
      } catch (error) {
        console.error('[YTMusicService] Error leyendo archivo de cookies:', error);
      }
    }

    // Parsear cookies (soporta formato Netscape y estándar)
    if (cookieString) {
      cookieString = this.parseCookies(cookieString);

      playdl.setToken({
        youtube: { cookie: cookieString },
      });
      console.log('[YTMusicService] Cookies aplicadas (longitud:', cookieString.length, ')');
    }

    try {
      // play-dl API cambió, ffmpeg ya no es método público
      // Solo verificar que está disponible
      const ffmpeg = await (playdl as any).ffmpeg?.();
      if (!ffmpeg) {
        console.warn('[YTMusicService] FFmpeg no encontrado, usando ffmpeg-static');
      }
    } catch {
      console.warn('[YTMusicService] Error verificando FFmpeg');
    }

    this.initialized = true;
    console.log('[YTMusicService] Inicializado correctamente (play-dl + ytdl-core)');
  }

  async search(options: SearchOptions): Promise<SearchResult> {
    await this.initialize();

    const { query, limit = 10, requestedBy } = options;
    const results: QueueTrack[] = [];

    try {
      // play-dl search funciona mejor sin source parameter (auto-detecta)
      const searchResults = await (playdl as any).search(query, {
        limit: Math.min(limit, 20),
      }) as PlayDLSearchResult[];

      for (const item of searchResults) {
        if (item.type !== 'video') continue;

        try {
          const track = this.mapToTrack(item as unknown as PlayDLVideoDetails, requestedBy);
          if (track) results.push(track);
        } catch (itemError) {
          // Skip bad items silently
          console.debug('[YTMusicService] Item inválido omitido:', itemError);
        }
      }

      const playlistInfo = searchResults.find(item => item.type === 'playlist') as PlayDLPlaylist | undefined;

      return {
        tracks: results,
        playlist: playlistInfo ? {
          title: playlistInfo.title,
          url: playlistInfo.url,
          trackCount: playlistInfo.total_items ?? results.length,
        } : undefined,
      };
    } catch (error) {
      console.error('[YTMusicService] Error en búsqueda:', error);
      throw new Error(`Error al buscar: ${error instanceof Error ? error.message : 'Desconocido'}`);
    }
  }

  async resolveTrack(url: string, requestedBy: string): Promise<QueueTrack | null> {
    await this.initialize();

    try {
      const info = await (playdl as any).video_info(url) as PlayDLVideo;
      if (!info?.video_details) return null;

      return this.mapToTrack(info.video_details, requestedBy);
    } catch (error) {
      console.error('[YTMusicService] Error resolviendo URL:', error);
      return null;
    }
  }

  async getStream(track: QueueTrack): Promise<{ stream: Readable; streamInfo: PlayDLVideoDetails }> {
    await this.initialize();

    try {
      const videoId = this.extractVideoId(track.url) || track.raw?.videoId as string;
      if (!videoId) {
        throw new Error('No se pudo obtener videoId para el stream');
      }

      const url = `https://www.youtube.com/watch?v=${videoId}`;

      // Usar ytdl-core para streaming (play-dl tiene bug con formatos DASH de audio)
      const stream = this.ytdl.download(url, {
        quality: 'highestaudio',
        filter: { hasAudio: true, hasVideo: false },
      }) as Readable;

      // Obtener info del video usando play-dl (para metadatos consistentes)
      const info = await (playdl as any).video_info(url) as PlayDLVideo;
      if (!info?.video_details) throw new Error('No se pudo obtener info del video');

      return { stream, streamInfo: info.video_details };
    } catch (error) {
      console.error('[YTMusicService] Error obteniendo stream:', error);
      throw new Error(`Error al obtener stream de audio: ${error instanceof Error ? error.message : 'Desconocido'}`);
    }
  }

  extractVideoId(url: string): string | null {
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
      /music\.youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/,
      /youtube\.com\/playlist\?.*[&?]v=([a-zA-Z0-9_-]{11})/,
    ];

    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match?.[1]) return match[1];
    }

    if (/^[a-zA-Z0-9_-]{11}$/.test(url)) return url;

    return null;
  }

  isYTMusicUrl(url: string): boolean {
    return url.includes('music.youtube.com');
  }

  /**
   * Parsea cookies en formato Netscape (tab-separated) o estándar (name=value; ...)
   */
  private parseCookies(cookieString: string): string {
    const lines = cookieString.split('\n');
    const cookies: string[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      // Formato Netscape: domain	flag	path	secure	expiration	name	value
      if (trimmed.includes('\t')) {
        const parts = trimmed.split('\t');
        if (parts.length >= 7) {
          const name = parts[5];
          const value = parts[6];
          if (name && value) {
            cookies.push(`${name}=${value}`);
          }
        }
      }
      // Formato estándar: name=value; name=value
      else if (trimmed.includes('=')) {
        // Ya viene en formato correcto, solo agregar
        const pairs = trimmed.split(';');
        for (const pair of pairs) {
          const p = pair.trim();
          if (p && p.includes('=')) {
            cookies.push(p);
          }
        }
      }
    }

    return cookies.join('; ');
  }

  private mapToTrack(item: PlayDLVideoDetails, requestedBy: string): QueueTrack | null {
    if (!item) return null;

    const video = item;
    const source: TrackSource = this.isYTMusicUrl(video.url) ? 'youtube_music' : 'youtube';

    return createTrack({
      title: video.title ?? 'Título desconocido',
      author: video.channel?.name ?? 'Artista desconocido',
      duration: video.durationInSec ?? 0,
      thumbnail: video.thumbnail?.url,
      url: video.url,
      source,
      requestedBy,
      requestedAt: Date.now(),
      raw: {
        videoId: video.id,
        channelId: video.channel?.id,
        viewCount: video.views,
        uploadDate: video.uploadedAt,
        isLive: video.live,
      },
    });
  }
}

export const ytMusicService = new YTMusicService();