// ===== PRUEBAS: ESTADO DE VOZ MIENTRAS SE CONECTA Y TRAS UN FALLO (SIN DISCORD NI RED) =====
import { EventEmitter } from 'node:events';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { joinVoiceChannel, entersState, type VoiceConnection } from '@discordjs/voice';
import type { Guild } from 'discord.js';
import { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { QueueManager } from '@/services/QueueManager.js';
import { botChannelOf } from '@/commands/music/voiceAccess.js';

vi.mock('@discordjs/voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@discordjs/voice')>();
  return { ...actual, joinVoiceChannel: vi.fn(), entersState: vi.fn() };
});

const GUILD = { id: 'guild-1', voiceAdapterCreator: () => ({}) } as unknown as Guild;

/** Conexión falsa: basta con un estado y un destroy */
function fakeConnection() {
  const connection = Object.assign(new EventEmitter(), {
    state: { status: 'signalling' } as { status: string },
    subscribe: vi.fn(),
    destroy: vi.fn(() => {
      connection.state.status = 'destroyed';
      connection.emit('cerrada'); // una espera pendiente de "lista" se rechaza al destruirla
    }),
  });
  return connection;
}

function setup() {
  const queueManager = new QueueManager();
  const manager = new VoiceConnectionManager(queueManager, { connectTimeout: 1000 });
  const state = queueManager.getState(GUILD.id);
  const connection = fakeConnection();
  vi.mocked(joinVoiceChannel).mockReturnValue(connection as unknown as VoiceConnection);
  return { manager, state, connection };
}

beforeEach(() => {
  vi.stubEnv('DISCORD_TOKEN', 'prueba');
  vi.stubEnv('DISCORD_CLIENT_ID', '123456789012345678');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('estado de voz mientras conecta', () => {
  it('mientras espera la conexión, el canal de destino cuenta como el del bot', async () => {
    const { manager, state } = setup();
    let ready!: () => void;
    vi.mocked(entersState).mockImplementation(
      () =>
        new Promise<never>((resolve) => {
          ready = () => resolve(undefined as never);
        }),
    );

    const connecting = manager.connect(GUILD, 'voz-A');
    await vi.waitFor(() => expect(joinVoiceChannel).toHaveBeenCalled());

    expect(state.connecting).toBe(true);
    expect(state.voiceState.connected).toBe(false);
    expect(state.voiceState.channelId).toBe('voz-A');
    expect(
      botChannelOf(
        { connected: state.voiceState.connected, connecting: state.connecting, channelId: state.voiceState.channelId },
        false,
      ),
    ).toBe('voz-A');

    ready();
    await connecting;
    expect(state.connecting).toBe(false);
    expect(state.voiceState).toMatchObject({ connected: true, channelId: 'voz-A' });
  });

  it('si la conexión falla, deja de estar conectando y el canal anterior no cuenta', async () => {
    const { manager, state } = setup();
    vi.mocked(entersState).mockRejectedValue(new Error('timeout'));

    await expect(manager.connect(GUILD, 'voz-A')).rejects.toThrow('No se pudo conectar');

    expect(state.connecting).toBe(false);
    expect(state.voiceState.connected).toBe(false);
    // El canal queda como resto de la conexión fallida, pero el bot no está en ningún canal
    expect(state.voiceState.channelId).toBe('voz-A');
    expect(
      botChannelOf(
        { connected: state.voiceState.connected, connecting: state.connecting, channelId: state.voiceState.channelId },
        false,
      ),
    ).toBeUndefined();
  });

  it('/stop durante la conexión la corta y no deja al bot conectado', async () => {
    const { manager, state, connection } = setup();
    vi.mocked(entersState).mockImplementation(
      () =>
        new Promise<never>((_resolve, reject) => {
          connection.once('cerrada', () => reject(new Error('cerrada')));
        }),
    );

    const connecting = manager.connect(GUILD, 'voz-A');
    await vi.waitFor(() => expect(joinVoiceChannel).toHaveBeenCalled());
    await manager.disconnect(GUILD.id);

    await expect(connecting).rejects.toThrow('No se pudo conectar');
    expect(connection.destroy).toHaveBeenCalled();
    expect(state.connecting).toBe(false);
    expect(state.voiceState.connected).toBe(false);
  });
});
