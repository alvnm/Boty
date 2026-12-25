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
    expect(() => parseConfig({ ...base, VOICE_IDLE_TIMEOUT: '2147483648' })).toThrow(
      /VOICE_IDLE_TIMEOUT.*2147483647/,
    );
  });

  it('rechaza un VOICE_IDLE_TIMEOUT por debajo del mínimo', () => {
    expect(() => parseConfig({ ...base, VOICE_IDLE_TIMEOUT: '999' })).toThrow(/VOICE_IDLE_TIMEOUT/);
  });
});
