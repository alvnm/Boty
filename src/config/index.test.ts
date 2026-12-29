// ===== PRUEBAS: CONFIGURACIÓN DE ENTORNO =====
import { describe, it, expect } from 'vitest';
import { parseConfig } from '@/config/index.js';

// Entorno mínimo válido; cada prueba lo amplía. No lee process.env ni ningún .env.
const base = {
  DISCORD_TOKEN: 'token-de-prueba',
  DISCORD_CLIENT_ID: '12345678901234567',
};

describe('parseConfig', () => {
  it('aplica los valores por defecto cuando las opcionales no están', () => {
    const config = parseConfig({ ...base });

    expect(config.LOG_LEVEL).toBe('info');
    expect(config.MAX_QUEUE_SIZE).toBe(200);
    expect(config.VOICE_IDLE_TIMEOUT).toBe(300_000);
    expect(config.DEFAULT_VOLUME).toBe(0.5);
  });

  it('trata una variable opcional vacía como no puesta', () => {
    const config = parseConfig({
      ...base,
      LOG_LEVEL: '',
      MAX_QUEUE_SIZE: '',
      VOICE_IDLE_TIMEOUT: '',
      DEFAULT_VOLUME: '',
      YTMUSIC_COOKIES: '',
      YTMUSIC_COOKIES_FILE: '',
    });

    expect(config.LOG_LEVEL).toBe('info');
    expect(config.MAX_QUEUE_SIZE).toBe(200);
    expect(config.VOICE_IDLE_TIMEOUT).toBe(300_000);
    expect(config.DEFAULT_VOLUME).toBe(0.5);
    expect(config.YTMUSIC_COOKIES).toBeUndefined();
  });

  it('trata una variable opcional con solo espacios como no puesta', () => {
    const config = parseConfig({ ...base, MAX_QUEUE_SIZE: '   ', DEFAULT_VOLUME: '\t', LOG_LEVEL: ' ' });

    expect(config.MAX_QUEUE_SIZE).toBe(200);
    expect(config.DEFAULT_VOLUME).toBe(0.5);
    expect(config.LOG_LEVEL).toBe('info');
  });

  it('respeta MAX_QUEUE_SIZE=0 y DEFAULT_VOLUME=0 escritos a propósito', () => {
    const config = parseConfig({ ...base, MAX_QUEUE_SIZE: '0', DEFAULT_VOLUME: '0' });

    expect(config.MAX_QUEUE_SIZE).toBe(0);
    expect(config.DEFAULT_VOLUME).toBe(0);
  });

  it('exige DISCORD_TOKEN y DISCORD_CLIENT_ID aunque estén vacías o solo con espacios', () => {
    expect(() => parseConfig({ ...base, DISCORD_TOKEN: '' })).toThrow(/DISCORD_TOKEN/);
    expect(() => parseConfig({ ...base, DISCORD_TOKEN: '   ' })).toThrow(/DISCORD_TOKEN/);
    expect(() => parseConfig({ ...base, DISCORD_CLIENT_ID: '' })).toThrow(/DISCORD_CLIENT_ID/);
    expect(() => parseConfig({ ...base, DISCORD_CLIENT_ID: '  ' })).toThrow(/DISCORD_CLIENT_ID/);
  });

  it('acepta VOICE_IDLE_TIMEOUT en el máximo de 2147483647 ms', () => {
    const config = parseConfig({ ...base, VOICE_IDLE_TIMEOUT: '2147483647' });

    expect(config.VOICE_IDLE_TIMEOUT).toBe(2_147_483_647);
  });

  it('rechaza un VOICE_IDLE_TIMEOUT por encima del máximo con un mensaje claro', () => {
    expect(() => parseConfig({ ...base, VOICE_IDLE_TIMEOUT: '2147483648' })).toThrow(/VOICE_IDLE_TIMEOUT.*2147483647/);
  });

  it('rechaza un VOICE_IDLE_TIMEOUT por debajo del mínimo', () => {
    expect(() => parseConfig({ ...base, VOICE_IDLE_TIMEOUT: '999' })).toThrow(/VOICE_IDLE_TIMEOUT/);
  });
});

/** Devuelve el mensaje del error de validación (o lanza si la validación pasa) */
function mensajeDeError(env: Record<string, string | undefined>): string {
  try {
    parseConfig(env);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('Se esperaba un error de validación');
}

describe('parseConfig: coerción y valores válidos', () => {
  it('convierte números escritos con espacios, en hexadecimal o con exponente', () => {
    expect(parseConfig({ ...base, MAX_QUEUE_SIZE: ' 12 ' }).MAX_QUEUE_SIZE).toBe(12);
    expect(parseConfig({ ...base, MAX_QUEUE_SIZE: '0x10' }).MAX_QUEUE_SIZE).toBe(16);
    expect(parseConfig({ ...base, MAX_QUEUE_SIZE: '1e2' }).MAX_QUEUE_SIZE).toBe(100);
  });

  it('convierte DEFAULT_VOLUME desde texto y acepta los límites 0 y 1', () => {
    expect(parseConfig({ ...base, DEFAULT_VOLUME: '0.25' }).DEFAULT_VOLUME).toBe(0.25);
    expect(parseConfig({ ...base, DEFAULT_VOLUME: '1' }).DEFAULT_VOLUME).toBe(1);
  });

  it('acepta cada LOG_LEVEL válido y recorta los espacios de DISCORD_TOKEN', () => {
    for (const level of ['debug', 'info', 'warn', 'error']) {
      expect(parseConfig({ ...base, LOG_LEVEL: level }).LOG_LEVEL).toBe(level);
    }
    const config = parseConfig({ ...base, DISCORD_TOKEN: '  abc  ' });
    expect(config.DISCORD_TOKEN).toBe('abc');
  });

  it('deja YTMUSIC_COOKIES y YTMUSIC_COOKIES_FILE con su valor cuando están puestas', () => {
    const config = parseConfig({ ...base, YTMUSIC_COOKIES: 'a=b', YTMUSIC_COOKIES_FILE: 'cookies.txt' });
    expect(config.YTMUSIC_COOKIES).toBe('a=b');
    expect(config.YTMUSIC_COOKIES_FILE).toBe('cookies.txt');
  });
});

describe('parseConfig: mensajes de error mostrados al usuario', () => {
  it('avisa de DISCORD_TOKEN y DISCORD_CLIENT_ID ausentes', () => {
    expect(mensajeDeError({ DISCORD_CLIENT_ID: base.DISCORD_CLIENT_ID })).toBe(
      'Configuración inválida:\nDISCORD_TOKEN: Required',
    );
    expect(mensajeDeError({ DISCORD_TOKEN: 't' })).toBe('Configuración inválida:\nDISCORD_CLIENT_ID: Required');
  });

  it('usa el texto propio para tokens vacíos y snowflakes no válidos', () => {
    expect(mensajeDeError({ ...base, DISCORD_TOKEN: '' })).toBe(
      'Configuración inválida:\nDISCORD_TOKEN: DISCORD_TOKEN es obligatorio',
    );
    expect(mensajeDeError({ ...base, DISCORD_CLIENT_ID: 'abc' })).toBe(
      'Configuración inválida:\nDISCORD_CLIENT_ID: DISCORD_CLIENT_ID debe ser un snowflake válido',
    );
  });

  it('avisa de un LOG_LEVEL no válido con la lista de niveles', () => {
    expect(mensajeDeError({ ...base, LOG_LEVEL: 'trace' })).toBe(
      "Configuración inválida:\nLOG_LEVEL: Invalid enum value. Expected 'debug' | 'info' | 'warn' | 'error', received 'trace'",
    );
  });

  it('avisa de MAX_QUEUE_SIZE no numérico, decimal o negativo', () => {
    expect(mensajeDeError({ ...base, MAX_QUEUE_SIZE: 'abc' })).toBe(
      'Configuración inválida:\nMAX_QUEUE_SIZE: Expected number, received nan',
    );
    expect(mensajeDeError({ ...base, MAX_QUEUE_SIZE: '1.5' })).toBe(
      'Configuración inválida:\nMAX_QUEUE_SIZE: Expected integer, received float',
    );
    expect(mensajeDeError({ ...base, MAX_QUEUE_SIZE: '-1' })).toBe(
      'Configuración inválida:\nMAX_QUEUE_SIZE: Number must be greater than or equal to 0',
    );
  });

  it('avisa de DEFAULT_VOLUME fuera de rango o no numérico', () => {
    expect(mensajeDeError({ ...base, DEFAULT_VOLUME: '1.5' })).toBe(
      'Configuración inválida:\nDEFAULT_VOLUME: Number must be less than or equal to 1',
    );
    expect(mensajeDeError({ ...base, DEFAULT_VOLUME: '-0.1' })).toBe(
      'Configuración inválida:\nDEFAULT_VOLUME: Number must be greater than or equal to 0',
    );
    expect(mensajeDeError({ ...base, DEFAULT_VOLUME: 'x' })).toBe(
      'Configuración inválida:\nDEFAULT_VOLUME: Expected number, received nan',
    );
  });

  it('avisa de VOICE_IDLE_TIMEOUT no numérico, decimal, bajo el mínimo o por encima del máximo', () => {
    expect(mensajeDeError({ ...base, VOICE_IDLE_TIMEOUT: 'abc' })).toBe(
      'Configuración inválida:\nVOICE_IDLE_TIMEOUT: Expected number, received nan',
    );
    expect(mensajeDeError({ ...base, VOICE_IDLE_TIMEOUT: '1000.5' })).toBe(
      'Configuración inválida:\nVOICE_IDLE_TIMEOUT: Expected integer, received float',
    );
    expect(mensajeDeError({ ...base, VOICE_IDLE_TIMEOUT: '999' })).toBe(
      'Configuración inválida:\nVOICE_IDLE_TIMEOUT: VOICE_IDLE_TIMEOUT debe ser de al menos 1000 ms',
    );
    expect(mensajeDeError({ ...base, VOICE_IDLE_TIMEOUT: '2147483648' })).toBe(
      'Configuración inválida:\nVOICE_IDLE_TIMEOUT: VOICE_IDLE_TIMEOUT no puede superar 2147483647 ms (unos 24,8 días)',
    );
  });

  it('lista todos los problemas a la vez, uno por línea', () => {
    expect(mensajeDeError({ DISCORD_TOKEN: '', DISCORD_CLIENT_ID: 'x', LOG_LEVEL: 'x', MAX_QUEUE_SIZE: 'x' })).toBe(
      "Configuración inválida:\nDISCORD_TOKEN: DISCORD_TOKEN es obligatorio\nDISCORD_CLIENT_ID: DISCORD_CLIENT_ID debe ser un snowflake válido\nLOG_LEVEL: Invalid enum value. Expected 'debug' | 'info' | 'warn' | 'error', received 'x'\nMAX_QUEUE_SIZE: Expected number, received nan",
    );
  });
});
