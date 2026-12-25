// ===== CONFIGURACIÓN Y VALIDACIÓN DE ENTORNO =====
import { z } from 'zod';
import type { EnvConfig } from '@/types';

const envSchema = z.object({
  DISCORD_TOKEN: z.string().min(1, 'DISCORD_TOKEN es obligatorio'),
  DISCORD_CLIENT_ID: z.string().regex(/^\d{17,20}$/, 'DISCORD_CLIENT_ID debe ser un snowflake válido'),
  YTMUSIC_COOKIES: z.string().optional(),
  YTMUSIC_COOKIES_FILE: z.string().optional(),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  MAX_QUEUE_SIZE: z.coerce.number().int().min(0).default(200),
  VOICE_IDLE_TIMEOUT: z.coerce.number().int().min(1000).default(300_000),
  DEFAULT_VOLUME: z.coerce.number().min(0).max(1).default(0.5),
});

let cachedConfig: EnvConfig | null = null;

/**
 * Carga y valida la configuración desde process.env
 * Lanza error si falta algo obligatorio
 */
export function loadConfig(): EnvConfig {
  if (cachedConfig) return cachedConfig;

  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const errors = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuración inválida:\n${errors}`);
  }

  cachedConfig = result.data;
  return cachedConfig;
}

/**
 * Obtiene la configuración ya cargada (lanza si no se llamó loadConfig antes)
 */
export function getConfig(): EnvConfig {
  if (!cachedConfig) {
    return loadConfig();
  }
  return cachedConfig;
}

/** Resetea el cache (útil para tests) */
export function resetConfig(): void {
  cachedConfig = null;
}