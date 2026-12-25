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
 * Formatea número con separadores de miles
 */
export function formatNumber(num: number): string {
  return new Intl.NumberFormat('es-ES').format(num);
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
  emptyChar = '─'
): string {
  if (total <= 0) return emptyChar.repeat(length);

  const percentage = Math.max(0, Math.min(1, current / total));
  const filled = Math.round(percentage * length);
  const empty = length - filled;

  return `${filledChar.repeat(filled)}${emptyChar.repeat(empty)}`;
}

/**
 * Formatea un tramo de la cola para un embed; `firstPosition` es el número de la primera
 */
export function formatQueueTracks(
  tracks: readonly { title: string; author: string; duration: number; url: string; raw?: Record<string, unknown> }[],
  firstPosition: number
): string {
  return tracks
    .map((track, i) =>
      `${firstPosition + i}. [${formatTrackDuration(track)}] **${truncate(track.title, 50)}** - ${truncate(track.author, 30)}`)
    .join('\n');
}
