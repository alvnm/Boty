// ===== ESTRUCTURA DE PISTA =====
import { randomUUID } from 'crypto';
import type { QueueTrack, TrackMetadata, TrackSource } from '@/types';

/**
 * Crea una pista de cola a partir de metadatos básicos
 */
export function createTrack(metadata: TrackMetadata): QueueTrack {
  return {
    ...metadata,
    id: randomUUID(),
    requestedAt: metadata.requestedAt ?? Date.now(),
  };
}

/**
 * Formatea duración en segundos a MM:SS o HH:MM:SS
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '??:??';

  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Obtiene el nombre de la fuente legible
 */
export function getSourceLabel(source: TrackSource): string {
  const labels: Record<TrackSource, string> = {
    youtube: 'YouTube',
    youtube_music: 'YouTube Music',
    spotify: 'Spotify',
    soundcloud: 'SoundCloud',
    unknown: 'Desconocido',
  };
  return labels[source] ?? source;
}

/**
 * Crea un identificador corto para la pista (para logs/debug)
 */
export function getTrackIdentifier(track: QueueTrack): string {
  const source = getSourceLabel(track.source);
  return `[${source}] ${track.title} - ${track.author} (${formatDuration(track.duration)})`;
}

/**
 * Valida que una pista tenga los campos mínimos requeridos
 */
export function validateTrack(track: unknown): track is QueueTrack {
  if (!track || typeof track !== 'object') return false;
  const t = track as Record<string, unknown>;
  return (
    typeof t.id === 'string' &&
    typeof t.title === 'string' &&
    typeof t.author === 'string' &&
    typeof t.duration === 'number' &&
    typeof t.url === 'string' &&
    typeof t.source === 'string' &&
    typeof t.requestedBy === 'string' &&
    typeof t.requestedAt === 'number'
  );
}

/**
 * Clona una pista (útil para evitar mutaciones accidentales)
 */
export function cloneTrack(track: QueueTrack): QueueTrack {
  return { ...track, raw: track.raw ? { ...track.raw } : undefined };
}