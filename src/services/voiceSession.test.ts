// ===== PRUEBAS: CORTES DE VOZ, EXPULSIÓN Y MOVIMIENTOS DEL BOT (SIN DISCORD NI RED) =====
// Gestor de voz, reproductor, /stop y manejador de voz reales; solo la conexión es falsa.
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { joinVoiceChannel, type VoiceConnection } from '@discordjs/voice';
import type { ChatInputCommandInteraction, Client, Guild, TextChannel } from 'discord.js';
import { voiceStateUpdateEvent, injectVoiceStateDeps } from '@/events/voiceStateUpdate.js';
import { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import type { IMusicService } from '@/services/YTMusicService.js';
import { createTrack } from '@/structures/Track.js';
import { stopCommand, injectStopDeps } from '@/commands/music/stop.js';

vi.mock('@discordjs/voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@discordjs/voice')>();
  return { ...actual, joinVoiceChannel: vi.fn() };
});

const GUILD = { id: 'guild-1', voiceAdapterCreator: () => ({}) } as unknown as Guild;
const WEBSOCKET_CLOSE = 0;
const ADAPTER_UNAVAILABLE = 1;

/** Conexión falsa: cambia de estado como la real, emitiendo `stateChange` y el nombre del estado */
function fakeConnection() {
  const connection = Object.assign(new EventEmitter(), {
    state: { status: 'signalling' } as { status: string; reason?: number; closeCode?: number },
    subscribe: vi.fn(),
    rejoin: vi.fn(() => true),
    destroy: vi.fn(() => { connection.move('destroyed'); }),
    move(status: string, extra: { reason?: number; closeCode?: number } = {}) {
      const before = connection.state;
      connection.state = { status, ...extra };
      connection.emit('stateChange', before, connection.state);
      if (before.status !== status) connection.emit(status, before, connection.state);
    },
  });
  return connection;
}

function setup() {
  const messages: { content?: string }[] = [];
  const connections: ReturnType<typeof fakeConnection>[] = [];
  /** Con `false`, la conexión nueva se queda sin llegar a estar lista */
  const network = { up: true };
  vi.mocked(joinVoiceChannel).mockImplementation(() => {
    const connection = fakeConnection();
    connections.push(connection);
    if (network.up) queueMicrotask(() => connection.move('ready'));
    return connection as unknown as VoiceConnection;
  });

  const queueManager = new QueueManager({ onIdleDisconnect: async () => {} });
  const voiceManager: VoiceConnectionManager = new VoiceConnectionManager(queueManager, {
    onLost: (guildId) => musicPlayer.close(guildId, 'connection-lost'),
  });
  const musicPlayer: MusicPlayer = new MusicPlayer({
    queueManager,
    voiceManager,
    musicService: {
      openAudio: async () => ({ stream: new PassThrough(), format: 'webm-opus' }),
    } as unknown as IMusicService,
    getChannel: async () => ({
      isTextBased: () => true,
      send: async (message: { content?: string }) => { messages.push(message); },
    }) as unknown as TextChannel,
  });

  const state = () => queueManager.getState(GUILD.id);
  const queue = () => queueManager.getQueue(GUILD.id);
  const titles = () => [queue().current, ...queue().upcoming].filter(Boolean).map((t) => t!.title);
  const connection = () => connections.at(-1)!;

  /** Como un /play de dos canciones desde `voz-A` */
  const start = async () => {
    state().setTextChannelId('texto-1');
    state().updateVoiceState({ channelId: 'voz-A' });
    await musicPlayer.add(GUILD, async () => ['a', 'b'].map((title) => createTrack({
      title, author: 'Artista', duration: 100, source: 'youtube_music',
      url: `https://music.youtube.com/watch?v=${title}`, requestedBy: 'user-1', requestedAt: 0,
    })));
    await musicPlayer.play(GUILD);
    messages.length = 0;
  };

  /** Ejecuta /stop desde `voz-A` y devuelve la respuesta */
  const stop = async () => {
    injectStopDeps({ queueManager, musicPlayer });
    let reply: { embeds?: unknown[] } = {};
    await stopCommand.execute({
      guildId: GUILD.id,
      member: { voice: { channel: { id: 'voz-A' } } },
      reply: async (value: { embeds?: unknown[] }) => { reply = value; },
    } as unknown as ChatInputCommandInteraction);
    return reply;
  };

  injectVoiceStateDeps({ queueManager, voiceManager, musicPlayer });
  /** Quién queda en cada canal de voz */
  const listeners: Record<string, { user: { bot: boolean } }[]> = {};
  const client = {
    user: { id: 'bot' },
    channels: {
      cache: {
        get: (channelId: string) => ({
          isVoiceBased: () => true,
          members: { filter: (keep: (m: { user: { bot: boolean } }) => boolean) => ({ size: (listeners[channelId] ?? []).filter(keep).length }) },
        }),
      },
    },
  } as unknown as Client;
  /** Como un VoiceStateUpdate de Discord: `id` pasa del canal `from` al canal `to` */
  const voiceUpdate = (id: string, from: string | null, to: string | null) =>
    voiceStateUpdateEvent.execute(client, { id, channelId: from }, { id, channelId: to, guild: GUILD });

  return { listeners, voiceUpdate, queueManager, voiceManager, musicPlayer, messages, network, state, titles, connection, connections, start, stop };
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('DISCORD_TOKEN', 'prueba');
  vi.stubEnv('DISCORD_CLIENT_ID', '123456789012345678');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('corte de la conexión de voz', () => {
  it('si vuelve a estar lista a tiempo, la sesión sigue igual y no se avisa', async () => {
    const { start, connection, voiceManager, state, titles, messages } = setup();
    await start();

    connection().move('signalling');
    await wait(5_000);
    expect(state().voiceState.connected).toBe(false);
    expect(state().connecting).toBe(true); // su canal sigue contando como el del bot
    connection().move('connecting');
    connection().move('ready');
    await wait(60_000);

    expect(state().voiceState).toMatchObject({ connected: true, channelId: 'voz-A' });
    expect(state().connecting).toBe(false);
    expect(titles()).toEqual(['a', 'b']);
    expect(voiceManager.getPlayer(GUILD.id)).toBeDefined();
    expect(connection().destroy).not.toHaveBeenCalled();
    expect(messages).toEqual([]);
  });

  it('si no se recupera, limpia la sesión, avisa y no deja temporizadores', async () => {
    const { start, connection, voiceManager, titles, messages } = setup();
    await start();

    connection().move('disconnected', { reason: WEBSOCKET_CLOSE, closeCode: 4014 });
    await wait(19_000);
    expect(titles()).toEqual(['a', 'b']);
    await wait(2_000);

    expect(connection().destroy).toHaveBeenCalledTimes(1);
    expect(voiceManager.getPlayer(GUILD.id)).toBeUndefined();
    expect(voiceManager.getConnection(GUILD.id)).toBeUndefined();
    expect(titles()).toEqual([]);
    expect(messages).toHaveLength(1);
    expect(messages[0]!.content).toContain('conexión de voz');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('si la librería no reintenta sola, pide volver a entrar', async () => {
    const { start, connection } = setup();
    await start();

    connection().move('disconnected', { reason: ADAPTER_UNAVAILABLE });
    await wait(5_000);

    expect(connection().rejoin).toHaveBeenCalled();
  });

  it('tras un 4014 (expulsión o movimiento) no intenta volver a entrar por su cuenta', async () => {
    const { start, connection } = setup();
    await start();

    connection().move('disconnected', { reason: WEBSOCKET_CLOSE, closeCode: 4014 });
    await wait(60_000);

    expect(connection().rejoin).not.toHaveBeenCalled();
  });

  it('una conexión destruida desde fuera se trata como perdida en el acto', async () => {
    const { start, connection, titles, messages } = setup();
    await start();

    connection().move('destroyed');
    await wait(0);

    expect(titles()).toEqual([]);
    expect(messages).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('/stop durante la recuperación cierra la sesión y ya no llega ningún aviso', async () => {
    const { start, connection, stop, titles, messages } = setup();
    await start();
    connection().move('signalling');

    const reply = await stop();
    await wait(60_000);

    expect(reply.embeds).toBeDefined();
    expect(connection().destroy).toHaveBeenCalledTimes(1);
    expect(titles()).toEqual([]);
    expect(messages).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('/stop durante la recuperación funciona aunque no quede nada en cola', async () => {
    const { start, connection, stop, musicPlayer } = setup();
    await start();
    musicPlayer.skip(GUILD.id);
    musicPlayer.skip(GUILD.id);
    await wait(0);
    connection().move('signalling');

    const reply = await stop();

    expect(reply.embeds).toBeDefined();
    expect(connection().destroy).toHaveBeenCalled();
  });

  it('los cambios tardíos de una conexión ya cerrada no tocan la sesión nueva', async () => {
    const { start, connection, connections, state, titles, messages, musicPlayer } = setup();
    await start();
    await musicPlayer.close(GUILD.id, 'stop');
    await start();
    const [old] = connections;

    old!.move('signalling');
    old!.move('destroyed');
    await wait(60_000);

    expect(state().voiceState.connected).toBe(true);
    expect(state().connecting).toBe(false);
    expect(titles()).toEqual(['a', 'b']);
    expect(connection().destroy).not.toHaveBeenCalled();
    expect(messages).toEqual([]);
  });
});

describe('cierre mientras conecta por primera vez', () => {
  it('no deja vivo el plazo de conexión', async () => {
    const { network, state, musicPlayer, connection, voiceManager } = setup();
    network.up = false;
    state().updateVoiceState({ channelId: 'voz-A' });
    const connecting = voiceManager.connect(GUILD, 'voz-A');
    const rejected = expect(connecting).rejects.toThrow('No se pudo conectar');
    await wait(0);

    await musicPlayer.close(GUILD.id, 'stop');
    await rejected;

    expect(connection().destroy).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('cambios de voz', () => {
  it('expulsar al bot cierra la sesión, sin aviso', async () => {
    const { start, voiceUpdate, voiceManager, titles, messages, connection } = setup();
    await start();

    await voiceUpdate('bot', 'voz-A', null);
    await wait(60_000);

    expect(voiceManager.getConnection(GUILD.id)).toBeUndefined();
    expect(connection().destroy).toHaveBeenCalledTimes(1);
    expect(titles()).toEqual([]);
    expect(messages).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['antes', true],
    ['después', false],
  ])('expulsado con el 4014 llegando %s del cambio de voz: un solo cierre', async (_cuando, closeFirst) => {
    const { start, voiceUpdate, connection, titles, messages } = setup();
    await start();
    const kicked = () => connection().move('disconnected', { reason: WEBSOCKET_CLOSE, closeCode: 4014 });

    if (closeFirst) kicked();
    await voiceUpdate('bot', 'voz-A', null);
    if (!closeFirst) kicked();
    await wait(60_000);

    expect(titles()).toEqual([]);
    expect(connection().destroy).toHaveBeenCalledTimes(1);
    expect(messages).toEqual([]);
  });

  it('mover al bot actualiza su canal y la música sigue', async () => {
    const { start, voiceUpdate, connection, state, titles, voiceManager } = setup();
    await start();

    // Discord corta con 4014, avisa del canal nuevo y la conexión vuelve sola
    connection().move('disconnected', { reason: WEBSOCKET_CLOSE, closeCode: 4014 });
    await voiceUpdate('bot', 'voz-A', 'voz-B');
    connection().move('connecting');
    connection().move('ready');
    await wait(60_000);

    expect(state().voiceState).toMatchObject({ connected: true, channelId: 'voz-B' });
    expect(titles()).toEqual(['a', 'b']);
    expect(voiceManager.getPlayer(GUILD.id)).toBeDefined();
  });

  it('el aviso atrasado de una salida propia no cierra la sesión que se está abriendo', async () => {
    const { start, voiceUpdate, musicPlayer, network, state, voiceManager, connection } = setup();
    await start();
    await musicPlayer.close(GUILD.id, 'stop');
    network.up = false;
    state().updateVoiceState({ channelId: 'voz-A' });
    const connecting = voiceManager.connect(GUILD, 'voz-A');
    await wait(0);

    await voiceUpdate('bot', 'voz-A', null); // el del /stop anterior
    connection().move('ready');

    await expect(connecting).resolves.toBeDefined();
    expect(state().voiceState.connected).toBe(true);
  });

  it('si se va la última persona, cierra la sesión', async () => {
    const { start, voiceUpdate, listeners, titles, connection } = setup();
    await start();
    listeners['voz-A'] = [{ user: { bot: true } }];

    await voiceUpdate('user-1', 'voz-A', null);

    expect(titles()).toEqual([]);
    expect(connection().destroy).toHaveBeenCalled();
  });

  it('si queda alguien escuchando, sigue', async () => {
    const { start, voiceUpdate, listeners, titles } = setup();
    await start();
    listeners['voz-A'] = [{ user: { bot: true } }, { user: { bot: false } }];

    await voiceUpdate('user-1', 'voz-A', 'voz-B');

    expect(titles()).toEqual(['a', 'b']);
  });

  it('sin conexión, que alguien salga del canal no borra la cola guardada', async () => {
    const { musicPlayer, voiceUpdate, state, titles } = setup();
    state().updateVoiceState({ channelId: 'voz-A' }); // resto de una conexión fallida
    await musicPlayer.add(GUILD, async () => [createTrack({
      title: 'a', author: 'Artista', duration: 100, source: 'youtube_music',
      url: 'https://music.youtube.com/watch?v=a', requestedBy: 'user-1', requestedAt: 0,
    })]);

    await voiceUpdate('user-1', 'voz-A', null);

    expect(titles()).toEqual(['a']);
  });
});
