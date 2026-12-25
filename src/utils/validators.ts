// ===== VALIDADORES =====
import type { TrackSource } from '@/types';

/** Regex para URLs de YouTube / YouTube Music */
const YT_URL_REGEX = /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be|music\.youtube\.com)\/.+$/;

/** Regex para URLs de Spotify */
const SPOTIFY_URL_REGEX = /^(https?:\/\/)?(open\.)?spotify\.com\/(track|album|playlist|artist)\/[a-zA-Z0-9]+/;

/** Regex para URLs de SoundCloud */
const SOUNDCLOUD_URL_REGEX = /^(https?:\/\/)?(www\.)?soundcloud\.com\/.+\/.+$/;

/**
 * Detecta la fuente basándose en la URL
 */
export function detectSource(url: string): TrackSource {
  if (url.includes('music.youtube.com')) return 'youtube_music';
  if (YT_URL_REGEX.test(url)) return 'youtube';
  if (SPOTIFY_URL_REGEX.test(url)) return 'spotify';
  if (SOUNDCLOUD_URL_REGEX.test(url)) return 'soundcloud';
  return 'unknown';
}

/**
 * Valida si una string es una URL válida
 */
export function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Valida si es una URL de YouTube/YT Music
 */
export function isYouTubeUrl(url: string): boolean {
  return YT_URL_REGEX.test(url);
}

/**
 * Valida si es una URL de Spotify
 */
export function isSpotifyUrl(url: string): boolean {
  return SPOTIFY_URL_REGEX.test(url);
}

/**
 * Valida si es una URL de SoundCloud
 */
export function isSoundCloudUrl(url: string): boolean {
  return SOUNDCLOUD_URL_REGEX.test(url);
}

/**
 * Valida que el volumen esté en rango 0-100 (para input de usuario)
 */
export function validateVolumeInput(input: string | number): number | null {
  const num = typeof input === 'string' ? parseFloat(input) : input;
  if (isNaN(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

/**
 * Valida que sea un snowflake de Discord válido (17-20 dígitos)
 */
export function isValidSnowflake(id: string): boolean {
  return /^\d{17,20}$/.test(id);
}

/**
 * Sanitiza query de búsqueda (remueve caracteres problemáticos)
 */
export function sanitizeSearchQuery(query: string): string {
  return query
    .trim()
    .replace(/[<>@{}]/g, '') // Caracteres que pueden causar problemas en Discord; & y # se conservan
    .slice(0, 200); // Límite razonable
}

/**
 * Valida opciones de búsqueda
 */
export function validateSearchOptions(options: { query: string; limit?: number }): { valid: boolean; error?: string } {
  if (!options.query || options.query.trim().length === 0) {
    return { valid: false, error: 'La consulta de búsqueda no puede estar vacía' };
  }

  if (options.query.length > 200) {
    return { valid: false, error: 'La consulta es demasiado larga (máx 200 caracteres)' };
  }

  if (options.limit !== undefined && (options.limit < 1 || options.limit > 25)) {
    return { valid: false, error: 'El límite debe estar entre 1 y 25' };
  }

  return { valid: true };
}