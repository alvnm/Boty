// ===== CONFIGURACIÓN Y VALIDACIÓN DE ENTORNO =====
import { z } from 'zod';
import type { EnvConfig } from '@/types';

/** Máximo que acepta setTimeout en Node (unos 24,8 días); por encima se dispara al instante */
const MAX_TIMEOUT_MS = 2_147_483_647;

/** Una variable vacía o solo con espacios se trata como no puesta (así toma su valor por defecto) */
const vacioComoAusente = (valor: unknown): unknown =>
  typeof valor === 'string' && valor.trim() === '' ? undefined : valor;

const envSchema = z.object({
  DISCORD_TOKEN: z.string().trim().min(1, 'DISCORD_TOKEN es obligatorio'),
  DISCORD_CLIENT_ID: z.string().trim().regex(/^\d{17,20}$/, 'DISCORD_CLIENT_ID debe ser un snowflake válido'),
  YTMUSIC_COOKIES: z.preprocess(vacioComoAusente, z.string().optional()),
  YTMUSIC_COOKIES_FILE: z.preprocess(vacioComoAusente, z.string().optional()),
  LOG_LEVEL: z.preprocess(
    vacioComoAusente,
    z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  ),
  MAX_QUEUE_SIZE: z.preprocess(
    vacioComoAusente,
    z.coerce.number().int().min(0).default(200),
  ),
  VOICE_IDLE_TIMEOUT: z.preprocess(
    vacioComoAusente,
    z.coerce
      .number()
      .int()
      .min(1000, 'VOICE_IDLE_TIMEOUT debe ser de al menos 1000 ms')
      .max(MAX_TIMEOUT_MS, `VOICE_IDLE_TIMEOUT no puede superar ${MAX_TIMEOUT_MS} ms (unos 24,8 días)`)
      .default(300_000),
  ),
  DEFAULT_VOLUME: z.preprocess(
    vacioComoAusente,
    z.coerce.number().min(0).max(1).default(0.5),
  ),
});

let cachedConfig: EnvConfig | null = null;

/**
 * Valida un entorno concreto (normalmente process.env) y devuelve la configuración.
 * Lanza error si falta algo obligatorio o algún valor no es válido.
 */
export function parseConfig(env: Record<string, string | undefined>): EnvConfig {
  const result = envSchema.safeParse(env);

  if (!result.success) {
    const errors = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuración inválida:\n${errors}`);
  }

  return result.data;
}

/**
 * Carga y valida la configuración desde process.env
 * Lanza error si falta algo obligatorio
 */
export function loadConfig(): EnvConfig {
  if (cachedConfig) return cachedConfig;

  cachedConfig = parseConfig(process.env);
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
