// ===== PRUEBAS: CÓDIGO DE CIERRE DE VOZ =====
import { EventEmitter } from 'node:events';
import { describe, it, expect, vi } from 'vitest';
import type { VoiceConnection } from '@discordjs/voice';
import { watchCloseCodes } from '@/services/voiceCloseCode.js';

function fakeConnection() {
  const connection = new EventEmitter();
  const change = (state: object) => connection.emit('stateChange', {}, state);
  return { connection: connection as unknown as VoiceConnection, change };
}

describe('watchCloseCodes', () => {
  it('registra y recuerda el código con el que se cierra la conexión, aunque la librería reintente sola', () => {
    const { connection, change } = fakeConnection();
    const log = vi.fn();
    const lastCode = watchCloseCodes(connection, log);
    const networking = new EventEmitter();

    change({ status: 'connecting', networking });
    change({ status: 'connecting', networking }); // misma red: no se escucha dos veces
    networking.emit('close', 4017);

    expect(lastCode()).toBe(4017);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toContain('4017');
  });

  it('sin cierres no hay código', () => {
    const { connection } = fakeConnection();

    expect(watchCloseCodes(connection, vi.fn())()).toBeUndefined();
  });
});
