// ===== ESTRUCTURA DE PISTA =====
import { randomUUID } from 'crypto';
import type { QueueTrack, TrackMetadata } from '@/types';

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
 * Clona una pista (útil para evitar mutaciones accidentales)
 */
export function cloneTrack(track: QueueTrack): QueueTrack {
  return { ...track, raw: track.raw ? { ...track.raw } : undefined };
}
