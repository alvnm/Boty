// ===== PRUEBAS: CORTES DE VOZ, EXPULSIÓN Y MOVIMIENTOS DEL BOT (SIN DISCORD NI RED) =====
// Gestor de voz, reproductor, /stop y manejador de voz reales; solo la conexión es falsa.
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  createAudioPlayer,
  joinVoiceChannel,
  type AudioPlayer,
  type AudioResource,
  type VoiceConnection,
} from '@discordjs/voice';
import type { ChatInputCommandInteraction, Client, Guild, TextChannel } from 'discord.js';
import { createVoiceStateUpdateEvent, channelHasListeners } from '@/events/voiceStateUpdate.js';
import { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { MusicError, type IMusicService } from '@/services/YTMusicService.js';
import { createTrack } from '@/structures/Track.js';
import { createStopCommand } from '@/commands/music/stop.js';
import { createPauseCommand } from '@/commands/music/pause.js';

vi.mock('@discordjs/voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@discordjs/voice')>();
  return { ...actual, joinVoiceChannel: vi.fn(), createAudioPlayer: vi.fn(actual.createAudioPlayer) };
});

const GUILD = { id: 'guild-1', voiceAdapterCreator: () => ({}) } as unknown as Guild;
const WEBSOCKET_CLOSE = 0;
const ADAPTER_UNAVAILABLE = 1;
const MINUTE = 60_000;

/** Conexión falsa: cambia de estado como la real, emitiendo `stateChange` y el nombre del estado */
function fakeConnection() {
  const connection = Object.assign(new EventEmitter(), {
    state: { status: 'signalling' } as { status: string; reason?: number; closeCode?: number },
    subscribe: vi.fn(),
    rejoin: vi.fn(() => true),
    destroy: vi.fn(() => {
      connection.move('destroyed');
    }),
    move(status: string, extra: { reason?: number; closeCode?: number } = {}) {
      const before = connection.state;
      connection.state = { status, ...extra };
      connection.emit('stateChange', before, connection.state);
      if (before.status !== status) connection.emit(status, before, connection.state);
    },
  });
  return connection;
}

const song = (title: string) =>
  createTrack({
    title,
    author: 'Artista',
    duration: 100,
    source: 'youtube_music',
    url: `https://music.youtube.com/watch?v=${title}`,
    requestedBy: 'user-1',
    requestedAt: 0,
  });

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

  const queueManager = new QueueManager();
  const voiceManager: VoiceConnectionManager = new VoiceConnectionManager(queueManager, {
    onLost: (guildId) => musicPlayer.close(guildId, 'connection-lost'),
  });
  const openAudio = vi.fn(async () => ({ stream: new PassThrough(), format: 'webm-opus' as const }));
  const musicPlayer: MusicPlayer = new MusicPlayer({
    queueManager,
    voiceManager,
    musicService: { openAudio } as unknown as IMusicService,
    hasListeners: (channelId) => channelHasListeners(client, channelId),
    idleTimeoutMs: 5 * MINUTE,
    getChannel: async () =>
      ({
        isTextBased: () => true,
        send: async (message: { content?: string }) => {
          messages.push(message);
        },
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
    await musicPlayer.add(GUILD, async () => ['a', 'b'].map(song));
    await musicPlayer.play(GUILD);
    messages.length = 0;
  };

  /** Ejecuta /stop desde `voz-A` y devuelve la respuesta */
  const stop = async () => {
    let reply: { embeds?: unknown[] } = {};
    await createStopCommand({ queueManager, musicPlayer }).execute({
      guildId: GUILD.id,
      member: { voice: { channel: { id: 'voz-A' } } },
      reply: async (value: { embeds?: unknown[] }) => {
        reply = value;
      },
    } as unknown as ChatInputCommandInteraction);
    return reply;
  };

  const voiceStateUpdateEvent = createVoiceStateUpdateEvent({ queueManager, voiceManager, musicPlayer });
  /** Quién queda en cada canal de voz */
  const listeners: Record<string, { user: { bot: boolean } }[]> = {
    'voz-A': [{ user: { bot: true } }, { user: { bot: false } }],
    'voz-B': [{ user: { bot: false } }],
  };
  const client = {
    user: { id: 'bot' },
    channels: {
      cache: {
        get: (channelId: string) => ({
          isVoiceBased: () => true,
          members: {
            filter: (keep: (m: { user: { bot: boolean } }) => boolean) => ({
              size: (listeners[channelId] ?? []).filter(keep).length,
            }),
          },
        }),
      },
    },
  } as unknown as Client;
  /** Como un VoiceStateUpdate de Discord: `id` pasa del canal `from` al canal `to` */
  const voiceUpdate = (id: string, from: string | null, to: string | null) =>
    voiceStateUpdateEvent.execute(client, { id, channelId: from }, { id, channelId: to, guild: GUILD });

  return {
    openAudio,
    listeners,
    voiceUpdate,
    queueManager,
    voiceManager,
    musicPlayer,
    messages,
    network,
    state,
    titles,
    connection,
    connections,
    start,
    stop,
  };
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

  /** Como un fallo de red de la conexión real: emite `error` y sigue intentando */
  const networkError = (connection: EventEmitter) => connection.emit('error', new Error('ECONNREFUSED'));

  it('los errores de red durante el corte no cierran la sesión si vuelve a tiempo', async () => {
    const { start, connection, state, titles, messages } = setup();
    await start();

    connection().move('signalling');
    networkError(connection());
    await wait(100);
    networkError(connection());
    await wait(250);
    connection().move('ready');
    await wait(60_000);

    expect(state().voiceState).toMatchObject({ connected: true, channelId: 'voz-A' });
    expect(state().connecting).toBe(false);
    expect(titles()).toEqual(['a', 'b']);
    expect(connection().destroy).not.toHaveBeenCalled();
    expect(messages).toEqual([]);
  });

  it('con errores de red y sin volver, cierra al vencer el margen original y avisa una vez', async () => {
    const { start, connection, titles, messages } = setup();
    await start();

    connection().move('signalling');
    for (let i = 0; i < 3; i++) {
      await wait(6_000);
      networkError(connection());
    }
    await wait(1_999); // 19 999 ms desde el corte
    expect(titles()).toEqual(['a', 'b']);
    await wait(1);

    expect(titles()).toEqual([]);
    expect(connection().destroy).toHaveBeenCalledTimes(1);
    await wait(60_000);
    expect(messages).toHaveLength(1);
    expect(messages[0]!.content).toContain('conexión de voz');
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['/stop', (context: ReturnType<typeof setup>) => context.stop()],
    ['la expulsión', (context: ReturnType<typeof setup>) => context.voiceUpdate('bot', 'voz-A', null)],
  ])('tras un error de red, %s cancela la espera al momento', async (_action, act) => {
    const context = setup();
    const { start, connection, titles, messages } = context;
    await start();
    connection().move('signalling');
    networkError(connection());
    await wait(100);

    await act(context);

    // Sin avanzar el reloj: no queda ni el plazo, ni el reintento, ni quien espere a "lista"
    expect(vi.getTimerCount()).toBe(0);
    expect(connection().listenerCount('ready')).toBe(0);
    expect(connection().destroy).toHaveBeenCalledTimes(1);
    expect(titles()).toEqual([]);
    expect(messages).toEqual([]);
  });

  it('una conexión destruida durante el corte se da por perdida sin dejar nada esperando', async () => {
    const { start, connection, titles, messages } = setup();
    await start();
    connection().move('signalling');
    networkError(connection());

    connection().move('destroyed');
    await wait(0);

    expect(titles()).toEqual([]);
    expect(messages).toHaveLength(1);
    expect(connection().listenerCount('ready')).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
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
  ])('expulsado con el 4014 llegando %s del cambio de voz: un solo cierre', async (_when, closeFirst) => {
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

  it('si se va la última persona, cierra la sesión al cabo de 1 minuto', async () => {
    const { start, voiceUpdate, listeners, titles, connection, messages } = setup();
    await start();
    listeners['voz-A'] = [{ user: { bot: true } }];

    await voiceUpdate('user-1', 'voz-A', null);
    await wait(MINUTE - 1);
    expect(titles()).toEqual(['a', 'b']);
    await wait(1);

    expect(messages).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);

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
    await musicPlayer.add(GUILD, async () => [
      createTrack({
        title: 'a',
        author: 'Artista',
        duration: 100,
        source: 'youtube_music',
        url: 'https://music.youtube.com/watch?v=a',
        requestedBy: 'user-1',
        requestedAt: 0,
      }),
    ]);

    await voiceUpdate('user-1', 'voz-A', null);

    expect(titles()).toEqual(['a']);
  });
});

describe('presencia e inactividad', () => {
  /** Como el AudioPlayer real: emite el nombre del estado al que pasa */
  class FakePlayer extends EventEmitter {
    state = { status: 'idle' };
    move(status: string) {
      if (this.state.status === status) return;
      this.state = { status };
      this.emit(status);
    }
    resource?: AudioResource;
    play(resource: AudioResource) {
      this.resource = resource;
      this.move('playing');
    }
    /** La canción llega a su fin: ha sonado y su stream se ha leído entero */
    end() {
      this.resource!.playbackDuration ||= 20;
      Object.defineProperty(this.resource!.playStream, 'readableEnded', { value: true });
      this.move('idle');
    }
    stop() {
      if (this.state.status === 'idle') return false;
      this.move('idle');
      return true;
    }
    pause() {
      if (this.state.status !== 'playing') return false;
      this.move('paused');
      return true;
    }
    unpause() {
      if (this.state.status !== 'paused') return false;
      this.move('playing');
      return true;
    }
  }

  function room() {
    const context = setup();
    const player = new FakePlayer();
    vi.mocked(createAudioPlayer).mockReturnValueOnce(player as unknown as AudioPlayer);
    const { listeners, voiceUpdate } = context;
    const leave = (channelId = 'voz-A') => {
      listeners[channelId] = [{ user: { bot: true } }];
      return voiceUpdate('user-1', channelId, null);
    };
    const comeBack = (channelId = 'voz-A') => {
      listeners[channelId] = [{ user: { bot: true } }, { user: { bot: false } }];
      return voiceUpdate('user-1', null, channelId);
    };
    /** ¿Sigue la sesión abierta? */
    const open = () => context.voiceManager.getConnection(GUILD.id) !== undefined;
    const status = () => player.state.status;
    return { ...context, player, leave, comeBack, open, status };
  }

  it('sin nadie pausa y, si vuelven antes de 1 minuto, reanuda y se queda', async () => {
    const { start, leave, comeBack, open, status, titles } = room();
    await start();

    await leave();
    expect(status()).toBe('paused');
    await wait(MINUTE - 1);
    await comeBack();
    await wait(60 * MINUTE);

    expect(status()).toBe('playing');
    expect(open()).toBe(true);
    expect(titles()).toEqual(['a', 'b']);
  });

  it('respeta la pausa puesta por una persona antes de que se fueran todos', async () => {
    const { start, leave, comeBack, status, musicPlayer } = room();
    await start();
    musicPlayer.pause(GUILD.id);

    await leave();
    await comeBack();

    expect(status()).toBe('paused');
  });

  it('un /pause sobre la pausa automática la convierte en manual', async () => {
    const { start, leave, comeBack, status, queueManager, musicPlayer } = room();
    await start();
    await leave();

    await createPauseCommand({ queueManager, musicPlayer }).execute({
      guildId: GUILD.id,
      member: { voice: { channel: { id: 'voz-A' } } },
      reply: async () => {},
    } as unknown as ChatInputCommandInteraction);
    await comeBack();

    expect(status()).toBe('paused');
  });

  it('en pausa sale a los 15 minutos aunque haya gente', async () => {
    const { start, open, musicPlayer, titles } = room();
    await start();
    musicPlayer.pause(GUILD.id);

    await wait(15 * MINUTE - 1);
    expect(open()).toBe(true);
    await wait(1);

    expect(open()).toBe(false);
    expect(titles()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('al acabarse la cola sale a los 5 minutos', async () => {
    const { start, open, player } = room();
    await start();
    player.end();
    await wait(0);
    player.end();
    await wait(0);

    await wait(5 * MINUTE - 1);
    expect(open()).toBe(true);
    await wait(1);

    expect(open()).toBe(false);
  });

  it('la parada por tres fallos cuenta como nada sonando', async () => {
    const { openAudio, musicPlayer, state, open, titles } = room();
    openAudio.mockRejectedValue(new MusicError('definitivo'));
    state().updateVoiceState({ channelId: 'voz-A' });
    await musicPlayer.add(GUILD, async () => ['a', 'b', 'c', 'd'].map(song));
    await musicPlayer.play(GUILD);
    await wait(0);
    expect(titles()).toEqual(['d']);

    await wait(5 * MINUTE - 1);
    expect(open()).toBe(true);
    await wait(1);

    expect(open()).toBe(false);
  });

  it('una búsqueda en marcha no cuenta como nada sonando', async () => {
    const { start, open, musicPlayer } = room();
    await start();
    musicPlayer.skip(GUILD.id);
    musicPlayer.skip(GUILD.id);
    await wait(4 * MINUTE);

    void musicPlayer.add(GUILD, () => new Promise(() => {}));
    await wait(10 * MINUTE);

    expect(open()).toBe(true);
  });

  it('mover al bot a un canal sin gente pausa y sale; a uno con gente, reanuda', async () => {
    const { start, voiceUpdate, listeners, open, status } = room();
    await start();
    listeners['voz-C'] = [];

    await voiceUpdate('bot', 'voz-A', 'voz-C');
    expect(status()).toBe('paused');
    await wait(MINUTE / 2);
    await voiceUpdate('bot', 'voz-C', 'voz-B');
    expect(status()).toBe('playing');
    await wait(60 * MINUTE);
    expect(open()).toBe(true);

    await voiceUpdate('bot', 'voz-B', 'voz-C');
    await wait(MINUTE);
    expect(open()).toBe(false);
  });

  it('si el canal se vacía mientras se conecta, empieza en pausa y sale al minuto', async () => {
    const { network, connection, start, leave, open, status } = room();
    network.up = false;
    const starting = start();
    await wait(0);

    await leave();
    connection().move('ready');
    await starting;

    expect(status()).toBe('paused');
    await wait(MINUTE);
    expect(open()).toBe(false);
  });

  it('la canción que se carga con el canal vacío queda en pausa, sin alargar el minuto', async () => {
    const { start, leave, open, status, musicPlayer } = room();
    await start();
    await leave();
    await wait(MINUTE / 2);

    musicPlayer.skip(GUILD.id);
    await wait(0);

    expect(status()).toBe('paused');
    await wait(MINUTE / 2);
    expect(open()).toBe(false);
  });

  it('si se van todos durante un corte, pausa al recuperarse y reanuda al volver', async () => {
    const { start, connection, player, leave, comeBack, status } = room();
    await start();
    connection().move('signalling');
    player.move('autopaused');

    await leave();
    connection().move('ready');
    await wait(0);
    player.move('playing');

    expect(status()).toBe('paused');
    await comeBack();
    expect(status()).toBe('playing');
  });

  it('un corte no cuenta como pausa ni como inactividad', async () => {
    const { start, connection, player, open, status } = room();
    await start();

    connection().move('signalling');
    player.move('autopaused');
    await wait(10_000);
    connection().move('ready');
    player.move('playing');
    await wait(60 * MINUTE);

    expect(open()).toBe(true);
    expect(status()).toBe('playing');
  });

  it('si no se llega a conectar, no corre ningún plazo y la cola se conserva', async () => {
    const { network, start, titles } = room();
    network.up = false;
    const starting = start();
    await wait(15_000);
    await starting;

    await wait(60 * MINUTE);

    expect(titles()).toEqual(['a', 'b']);
  });

  it('el cierre por apagado no deja plazos vivos', async () => {
    const { start, leave, musicPlayer } = room();
    await start();
    await leave();

    await musicPlayer.closeAll('shutdown');

    expect(vi.getTimerCount()).toBe(0);
  });
});
