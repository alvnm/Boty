// ===== CÓDIGO DE CIERRE DE LA CONEXIÓN DE VOZ =====
import type { VoiceConnection } from '@discordjs/voice';
import type { EventEmitter } from 'node:events';

/**
 * Registra el código de cada cierre del WebSocket de voz y devuelve el último.
 * El estado `Disconnected` solo conserva el código 4014: con el resto, `@discordjs/voice`
 * reintenta solo, así que hay que escuchar la capa de red.
 */
export function watchCloseCodes(
  connection: VoiceConnection,
  log: (message: string) => void,
): () => number | undefined {
  let lastCode: number | undefined;
  const watched = new WeakSet<object>();

  connection.on('stateChange', (_oldState, newState) => {
    const networking = Reflect.get(newState, 'networking') as EventEmitter | undefined;
    if (!networking || watched.has(networking)) return;

    watched.add(networking);
    networking.on('close', (code: number) => {
      lastCode = code;
      log(`Conexión de voz cerrada con código ${code}`);
    });
  });

  return () => lastCode;
}
