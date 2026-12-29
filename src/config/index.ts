// ===== CONFIGURACIÓN Y VALIDACIÓN DE ENTORNO =====
import { z } from 'zod';
import type { EnvConfig } from '@/types';

/** Máximo que acepta setTimeout en Node (unos 24,8 días); por encima se dispara al instante */
const MAX_TIMEOUT_MS = 2_147_483_647;

/** Una variable vacía o solo con espacios se trata como no puesta (así toma su valor por defecto) */
const emptyAsMissing = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

/**
 * Textos de error de zod 3, que el bot ya mostraba al usuario. Zod 4 redacta otros,
 * así que se fijan aquí para que el aviso de configuración no cambie.
 */
const SIN_VALOR = { error: (iss: { input?: unknown }) => (iss.input === undefined ? 'Required' : undefined) };
const NO_NUMERO = {
  error: (iss: { code: string; expected?: string }) =>
    iss.code === 'invalid_type' && iss.expected === 'number' ? 'Expected number, received nan' : undefined,
};
const NIVELES_LOG = ['debug', 'info', 'warn', 'error'] as const;
const NO_ES_NIVEL = {
  error: (iss: { input?: unknown }) =>
    `Invalid enum value. Expected 'debug' | 'info' | 'warn' | 'error', received '${String(iss.input)}'`,
};
const MENOR_QUE_CERO = 'Number must be greater than or equal to 0';
const MAYOR_QUE_UNO = 'Number must be less than or equal to 1';

const envSchema = z.object({
  DISCORD_TOKEN: z.string(SIN_VALOR).trim().min(1, 'DISCORD_TOKEN es obligatorio'),
  DISCORD_CLIENT_ID: z
    .string(SIN_VALOR)
    .trim()
    .regex(/^\d{17,20}$/, 'DISCORD_CLIENT_ID debe ser un snowflake válido'),
  YTMUSIC_COOKIES: z.preprocess(emptyAsMissing, z.string().optional()),
  YTMUSIC_COOKIES_FILE: z.preprocess(emptyAsMissing, z.string().optional()),
  LOG_LEVEL: z.preprocess(emptyAsMissing, z.enum(NIVELES_LOG, NO_ES_NIVEL).default('info')),
  MAX_QUEUE_SIZE: z.preprocess(
    emptyAsMissing,
    z.coerce.number(NO_NUMERO).int('Expected integer, received float').min(0, MENOR_QUE_CERO).default(200),
  ),
  VOICE_IDLE_TIMEOUT: z.preprocess(
    emptyAsMissing,
    z.coerce
      .number(NO_NUMERO)
      .int('Expected integer, received float')
      .min(1000, 'VOICE_IDLE_TIMEOUT debe ser de al menos 1000 ms')
      .max(MAX_TIMEOUT_MS, `VOICE_IDLE_TIMEOUT no puede superar ${MAX_TIMEOUT_MS} ms (unos 24,8 días)`)
      .default(300_000),
  ),
  DEFAULT_VOLUME: z.preprocess(
    emptyAsMissing,
    z.coerce.number(NO_NUMERO).min(0, MENOR_QUE_CERO).max(1, MAYOR_QUE_UNO).default(0.5),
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
    const errors = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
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
