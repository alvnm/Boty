// ===== UTILIDADES DE FORMATO =====

/**
 * Formatea segundos a MM:SS o HH:MM:SS
 */
export function formatDurationSec(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '??:??';

  const totalSeconds = Math.floor(seconds);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Duración de una pista (en segundos); los directos no tienen
 */
export function formatTrackDuration(track: { duration: number; raw?: Record<string, unknown> }): string {
  return track.raw?.isLive ? 'En vivo' : formatDurationSec(track.duration);
}

/**
 * Trunca texto a longitud máxima con elipsis
 */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 1) + '…';
}

/**
 * Crea barra de progreso visual
 */
export function createProgressBar(
  current: number,
  total: number,
  length = 20,
  filledChar = '━',
  emptyChar = '─',
): string {
  if (total <= 0) return emptyChar.repeat(length);

  const percentage = Math.max(0, Math.min(1, current / total));
  const filled = Math.round(percentage * length);
  const empty = length - filled;

  return `${filledChar.repeat(filled)}${emptyChar.repeat(empty)}`;
}

/** Límite de caracteres del valor de un campo de embed en Discord */
export const EMBED_FIELD_LIMIT = 1024;

/**
 * Formatea un tramo de la cola para un embed; `firstPosition` es el número de la primera.
 * Cada línea tiene un presupuesto fijo para que el campo entero quepa en `EMBED_FIELD_LIMIT`
 * sin perder ninguna línea: título y autor se recortan dentro de ese presupuesto.
 */
export function formatQueueTracks(
  tracks: readonly { title: string; author: string; duration: number; url: string; raw?: Record<string, unknown> }[],
  firstPosition: number,
): string {
  if (tracks.length === 0) return '';

  const newlines = tracks.length - 1;
  const lineBudget = Math.floor((EMBED_FIELD_LIMIT - newlines) / tracks.length);

  return tracks
    .map((track, i) => {
      const head = `${firstPosition + i}. [${formatTrackDuration(track)}] `;
      const room = lineBudget - head.length - '****'.length - ' - '.length;
      const titleMax = Math.min(50, Math.max(1, room - 1));
      const authorMax = Math.min(30, Math.max(1, room - titleMax));
      const line = `${head}**${truncate(track.title, titleMax)}** - ${truncate(track.author, authorMax)}`;
      // Último recurso para números o duraciones absurdos: nunca se pasa del presupuesto
      return line.length > lineBudget ? line.slice(0, lineBudget) : line;
    })
    .join('\n');
}
