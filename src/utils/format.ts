// ===== UTILIDADES DE FORMATO =====

/**
 * Formatea milisegundos a MM:SS o HH:MM:SS
 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '??:??';

  const totalSeconds = Math.floor(ms / 1000);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Formatea segundos a MM:SS o HH:MM:SS
 */
export function formatDurationSec(seconds: number): string {
  return formatDuration(seconds * 1000);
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
  emptyChar = '━'
): string {
  if (total <= 0) return emptyChar.repeat(length);

  const percentage = Math.max(0, Math.min(1, current / total));
  const filled = Math.round(percentage * length);
  const empty = length - filled;

  return `${filledChar.repeat(filled)}${emptyChar.repeat(empty)}`;
}

/**
 * Formatea cola para embed de Discord
 */
export function formatQueueTracks(
  tracks: readonly { title: string; author: string; duration: number; url: string }[],
  currentIndex: number,
  maxLines = 10
): string {
  if (tracks.length === 0) return 'Cola vacía';

  const start = Math.max(0, currentIndex - 1);
  const end = Math.min(tracks.length, start + maxLines);
  const lines: string[] = [];

  for (let i = start; i < end; i++) {
    const track = tracks[i];
    const prefix = i === currentIndex ? '▶ ' : `${i + 1}. `;
    const duration = formatDurationSec(track.duration);
    lines.push(`${prefix}[${duration}] **${truncate(track.title, 50)}** - ${truncate(track.author, 30)}`);
  }

  if (tracks.length > end) {
    lines.push(`... y ${tracks.length - end} más`);
  }

  return lines.join('\n');
}

/**
 * Formatea timestamp a relative time (hace X tiempo)
 */
export function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `hace ${days}d`;
  if (hours > 0) return `hace ${hours}h`;
  if (minutes > 0) return `hace ${minutes}m`;
  return `hace ${seconds}s`;
}

/**
 * Escapa markdown de Discord
 */
export function escapeMarkdown(text: string): string {
  return text.replace(/[*_~`>|\\]/g, '\\$&');
}

/**
 * Construye mención de usuario
 */
export function userMention(userId: string): string {
  return `<@${userId}>`;
}

/**
 * Construye mención de canal
 */
export function channelMention(channelId: string): string {
  return `<#${channelId}>`;
}

/**
 * Construye mención de rol
 */
export function roleMention(roleId: string): string {
  return `<@&${roleId}>`;
}