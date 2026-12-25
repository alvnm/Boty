// ===== PRUEBAS: REPRODUCTOR (SIN DISCORD NI RED) =====
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AudioPlayer, AudioResource } from '@discordjs/voice';
import type { Guild } from 'discord.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicError, type IMusicService, type TrackAudio } from '@/services/YTMusicService.js';
import type { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { createTrack } from '@/structures/Track.js';
import type { LoopMode, QueueTrack } from '@/types';

const GUILD = { id: 'guild-1' } as Guild;

function track(title: string, extra: Partial<QueueTrack> = {}): QueueTrack {
  return {
    ...createTrack({
      title, author: 'Artista', duration: 100, source: 'youtube_music',
      url: `https://music.youtube.com/watch?v=${title}`, requestedBy: 'user-1', requestedAt: 0,
    }),
    ...extra,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/** Deja que se resuelvan las promesas pendientes */
const flush = () => vi.advanceTimersByTimeAsync(0);

/** Imita al AudioPlayer: `stop` emite `idle` en el acto */
class FakePlayer extends EventEmitter {
  state = { status: 'idle' };
  resource?: AudioResource;
  readonly played: string[] = [];

  play(resource: AudioResource) {
    this.resource = resource;
    this.played.push((resource.metadata as { track: QueueTrack }).track.title);
    this.state.status = 'playing';
    this.emit('playing');
  }
  stop() {
    if (this.state.status === 'idle') return false;
    this.state.status = 'idle';
    this.emit('idle');
    return true;
  }
  pause() {
    if (this.state.status !== 'playing') return false;
    this.state.status = 'paused';
    return true;
  }
  unpause() {
    if (this.state.status !== 'paused') return false;
    this.state.status = 'playing';
    return true;
  }
  /** La canción llega a su fin */
  end() {
    this.stop();
  }
  fail(error: Error) {
    this.emit('error', error);
    this.stop();
  }
}

function setup({ loop = 'off' as LoopMode } = {}) {
  const messages: any[] = [];
  /** Audios pedidos, en orden; `manual` deja sin resolver los de esos títulos */
  const opened: { title: string; stream: PassThrough; result: ReturnType<typeof deferred<TrackAudio>> }[] = [];
  const manual = new Set<string>();

  const openAudio = vi.fn((requested: QueueTrack) => {
    const stream = new PassThrough();
    const result = deferred<TrackAudio>();
    opened.push({ title: requested.title, stream, result });
    if (!manual.has(requested.title)) result.resolve({ stream, format: 'webm-opus' });
    return result.promise;
  });
  const musicService = { openAudio } as unknown as IMusicService;

  const queueManager = new QueueManager({ onIdleDisconnect: async () => {} });
  queueManager.getQueue(GUILD.id).setLoopMode(loop);
  queueManager.getState(GUILD.id).setTextChannelId('texto-1');

  const player = new FakePlayer();
  let connected = false;
  const connection = { manual: false, pending: deferred<void>() };
  const voiceManager = {
    getPlayer: () => (connected ? (player as unknown as AudioPlayer) : undefined),
    connect: vi.fn(async () => {
      if (connection.manual) await connection.pending.promise;
      connected = true;
      return player as unknown as AudioPlayer;
    }),
    disconnect: vi.fn(async () => {
      connected = false;
      player.stop();
    }),
  };
  queueManager.getState(GUILD.id).updateVoiceState({ channelId: 'voz-1' });

  const musicPlayer = new MusicPlayer({
    queueManager,
    voiceManager: voiceManager as unknown as VoiceConnectionManager,
    musicService,
    getChannel: async () => ({
      isTextBased: () => true,
      send: async (message: unknown) => { messages.push(message); },
    }) as any,
  });

  const queue = queueManager.getQueue(GUILD.id);
  /** Una petición por título, como harían varios /play */
  const add = async (titles: string[], next = false) => {
    for (const title of titles) await musicPlayer.add(GUILD, async () => [track(title)], { next });
  };
  const start = async (...titles: string[]) => {
    await add(titles);
    await musicPlayer.play(GUILD);
  };
  const stream = (title: string) => opened.filter((o) => o.title === title).at(-1)!.stream;
  const openedTitles = () => opened.map((o) => o.title);
  /** Avanza el reloj como si la canción actual llevara ese tiempo sonando */
  const listen = async (ms: number) => {
    player.resource!.playbackDuration += ms;
    await vi.advanceTimersByTimeAsync(ms);
  };

  return {
    musicPlayer, queue, player, voiceManager, connection, openAudio, opened, manual, messages,
    add, start, stream, openedTitles, listen,
  };
}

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

describe('avance automático', () => {
  it('al terminar una canción empieza la siguiente y lo avisa', async () => {
    const { start, player, queue, messages } = setup();
    await start('a', 'b');

    player.end();
    await flush();

    expect(player.played).toEqual(['a', 'b']);
    expect(queue.current?.title).toBe('b');
    expect(messages.at(-1).embeds[0].description).toContain('[b]');
  });

  it('al terminar la cola no queda nada, y lo siguiente que se pide suena', async () => {
    const { start, player, queue } = setup();
    await start('a');
    player.end();
    await flush();
    expect(queue.current).toBeNull();

    await start('b');

    expect(player.played).toEqual(['a', 'b']);
  });

  it('con bucle de canción repite la misma', async () => {
    const { start, player } = setup({ loop: 'track' });
    await start('a', 'b');

    player.end();
    await flush();

    expect(player.played).toEqual(['a', 'a']);
  });

  it('un fallo a mitad de canción lo avisa y pasa a la siguiente', async () => {
    const { start, player, messages } = setup({ loop: 'track' });
    await start('a', 'b');

    player.fail(new Error('aborted'));
    await flush();

    expect(player.played).toEqual(['a', 'b']);
    expect(messages.map((m) => m.content).join()).toContain('**a**');
  });

  it('si el audio no abre, lo avisa y pasa a la siguiente', async () => {
    const { add, musicPlayer, openAudio, player, messages } = setup();
    openAudio.mockRejectedValueOnce(new MusicError('definitivo'));
    await add(['a', 'b']);

    await musicPlayer.play(GUILD);
    await flush();

    expect(player.played).toEqual(['b']);
    expect(messages.map((m) => m.content).join()).toContain('**a**');
  });
});

describe('saltos', () => {
  it('/skip pasa a la siguiente aunque haya bucle de canción', async () => {
    const { start, musicPlayer, player } = setup({ loop: 'track' });
    await start('a', 'b');

    expect(musicPlayer.skip(GUILD.id)).toMatchObject({ current: { title: 'b' } });
    await flush();

    expect(player.played).toEqual(['a', 'b']);
  });

  it('/skip a una posición reproduce esa canción una sola vez', async () => {
    const { start, musicPlayer, player, queue } = setup();
    await start('a', 'b', 'c', 'd');

    musicPlayer.skip(GUILD.id, 2);
    await flush();
    player.end();
    await flush();

    expect(player.played).toEqual(['a', 'c', 'd']);
    expect(queue.current?.title).toBe('d');
  });

  it('una posición inexistente no corta la actual', async () => {
    const { start, musicPlayer, player, queue } = setup();
    await start('a', 'b');

    expect(musicPlayer.skip(GUILD.id, 5)).toBeNull();

    expect(player.state.status).toBe('playing');
    expect(queue.current?.title).toBe('a');
    expect(queue.length).toBe(1);
  });

  it('los avisos de una reproducción anterior se ignoran', async () => {
    const { start, musicPlayer, player, queue } = setup();
    await start('a', 'b', 'c');
    const [oldIdle] = player.listeners('idle');
    const [oldError] = player.listeners('error');

    musicPlayer.skip(GUILD.id);
    await flush();
    oldIdle();
    oldError(new Error('tarde'));
    await flush();

    expect(player.played).toEqual(['a', 'b']);
    expect(queue.current?.title).toBe('b');
  });
});

describe('parar o saltar durante una carga', () => {
  it('/stop no espera a la carga, la descarta y destruye su audio', async () => {
    const { add, musicPlayer, player, manual, opened, queue, voiceManager } = setup();
    manual.add('a');
    await add(['a']);
    const loading = musicPlayer.play(GUILD);

    await musicPlayer.stop(GUILD.id);
    opened[0].result.resolve({ stream: opened[0].stream, format: 'webm-opus' });
    await loading;

    expect(player.played).toEqual([]);
    expect(opened[0].stream.destroyed).toBe(true);
    expect(queue.isEmpty).toBe(true);
    expect(voiceManager.getPlayer()).toBeUndefined();
  });

  it('/stop mientras se conecta a voz no deja al bot dentro', async () => {
    const { add, musicPlayer, player, connection, stream, voiceManager } = setup();
    connection.manual = true;
    await add(['a']);
    const loading = musicPlayer.play(GUILD);

    await musicPlayer.stop(GUILD.id);
    connection.pending.resolve();
    await loading;

    expect(player.played).toEqual([]);
    expect(stream('a').destroyed).toBe(true);
    expect(voiceManager.getPlayer()).toBeUndefined();
  });

  it('/skip descarta la que cargaba y no abre una segunda conexión', async () => {
    const { add, musicPlayer, player, connection, stream, voiceManager } = setup();
    connection.manual = true;
    await add(['a', 'b']);
    const loading = musicPlayer.play(GUILD);

    musicPlayer.skip(GUILD.id);
    connection.pending.resolve();
    await loading;
    await flush();

    expect(player.played).toEqual(['b']);
    expect(stream('a').destroyed).toBe(true);
    expect(voiceManager.connect).toHaveBeenCalledTimes(1);
  });

  it('/stop mientras se busca hace que la canción no llegue a la cola', async () => {
    const { musicPlayer, queue } = setup();
    const search = deferred<QueueTrack[]>();
    const adding = musicPlayer.add(GUILD, () => search.promise);
    expect(musicPlayer.isBusy(GUILD.id)).toBe(true);

    await musicPlayer.stop(GUILD.id);
    search.resolve([track('a')]);

    await expect(adding).resolves.toMatchObject({ status: 'cancelled' });
    expect(queue.isEmpty).toBe(true);
    expect(musicPlayer.isBusy(GUILD.id)).toBe(false);
  });
});

describe('dos peticiones a la vez', () => {
  it('entran en el orden en que llegaron y solo empieza una canción', async () => {
    const { musicPlayer, queue, player, openAudio } = setup();
    const first = deferred<QueueTrack[]>();
    const second = deferred<QueueTrack[]>();
    const request = async (search: Promise<QueueTrack[]>) => {
      await musicPlayer.add(GUILD, () => search);
      await musicPlayer.play(GUILD);
    };
    const both = Promise.all([request(first.promise), request(second.promise)]);

    second.resolve([track('b')]);
    await flush();
    first.resolve([track('a')]);
    await both;

    expect(queue.current?.title).toBe('a');
    expect(queue.upcoming.map((t) => t.title)).toEqual(['b']);
    expect(player.played).toEqual(['a']);
    expect(openAudio).toHaveBeenCalledTimes(1);
  });

  it('el fallo de una búsqueda no bloquea la siguiente', async () => {
    const { musicPlayer, add, queue } = setup();
    const failing = musicPlayer.add(GUILD, async () => { throw new MusicError('temporal'); });
    const next = add(['b']);

    await expect(failing).rejects.toThrow(MusicError);
    await next;

    expect(queue.current?.title).toBe('b');
  });
});

describe('carga en paralelo', () => {
  it('abre el audio sin esperar a la conexión de voz', async () => {
    const { add, musicPlayer, player, connection, openAudio } = setup();
    connection.manual = true;
    await add(['a']);

    const loading = musicPlayer.play(GUILD);

    expect(openAudio).toHaveBeenCalledTimes(1);
    expect(player.played).toEqual([]);
    connection.pending.resolve();
    await loading;
    expect(player.played).toEqual(['a']);
  });

  it('si la conexión falla, descarta el audio y la canción sigue en la cola', async () => {
    const { add, musicPlayer, player, voiceManager, stream, queue, messages } = setup();
    voiceManager.connect.mockRejectedValueOnce(new Error('sin permiso'));
    await add(['a', 'b']);

    await musicPlayer.play(GUILD);
    await flush();

    expect(stream('a').destroyed).toBe(true);
    expect(queue.current?.title).toBe('a');
    expect(queue.length).toBe(1);
    expect(messages.at(-1).content).toContain('sin permiso');

    await musicPlayer.play(GUILD);
    expect(player.played).toEqual(['a']);
  });

  it('si fallan la conexión y el audio, la canción sigue en la cola', async () => {
    const { add, musicPlayer, voiceManager, openAudio, queue } = setup();
    voiceManager.connect.mockRejectedValueOnce(new Error('sin permiso'));
    openAudio.mockRejectedValueOnce(new MusicError('temporal'));
    await add(['a']);

    await musicPlayer.play(GUILD);

    expect(queue.current?.title).toBe('a');
  });
});

describe('preparación de la siguiente', () => {
  // Canciones de 100 s: la preparación empieza 30 s antes del final

  it('abre el audio antes de que termine la actual y lo usa al avanzar', async () => {
    const { start, player, openedTitles, listen } = setup();
    await start('a', 'b');
    await listen(69_000);
    expect(openedTitles()).toEqual(['a']);

    await listen(1_000);
    expect(openedTitles()).toEqual(['a', 'b']);

    player.end();
    await flush();
    expect(player.played).toEqual(['a', 'b']);
    expect(openedTitles()).toEqual(['a', 'b']);
  });

  it('el tiempo en pausa no cuenta', async () => {
    const { start, musicPlayer, openedTitles, listen } = setup();
    await start('a', 'b');
    await listen(50_000);

    musicPlayer.pause(GUILD.id);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(openedTitles()).toEqual(['a']);

    expect(musicPlayer.resume(GUILD.id)).toBe(true);
    await listen(20_000);
    expect(openedTitles()).toEqual(['a', 'b']);
  });

  it.each<[string, (context: ReturnType<typeof setup>) => unknown, string[]]>([
    ['/skip <posición>', ({ musicPlayer }) => musicPlayer.skip(GUILD.id, 2), ['a', 'b', 'c']],
    ['next', ({ add }) => add(['n'], true), ['a', 'b', 'n']],
    ['/clear', ({ musicPlayer }) => musicPlayer.clear(GUILD.id), ['a', 'b']],
    ['/stop', ({ musicPlayer }) => musicPlayer.stop(GUILD.id), ['a', 'b']],
    ['bucle', ({ musicPlayer }) => musicPlayer.setLoopMode(GUILD.id, 'track'), ['a', 'b', 'a']],
  ])('%s descarta el audio preparado', async (_case, change, expected) => {
    const context = setup();
    await context.start('a', 'b', 'c');
    await context.listen(70_000);
    const prepared = context.stream('b');

    await change(context);
    await flush();

    expect(prepared.destroyed).toBe(true);
    expect(context.openedTitles()).toEqual(expected);
  });

  it('descarta también un audio que todavía se estaba abriendo', async () => {
    const { start, musicPlayer, manual, opened, listen } = setup();
    manual.add('b');
    await start('a', 'b');
    await listen(70_000);

    musicPlayer.clear(GUILD.id);
    opened[1].result.resolve({ stream: opened[1].stream, format: 'webm-opus' });
    await flush();

    expect(opened[1].stream.destroyed).toBe(true);
  });

  it('si /skip llega a la canción preparada, la aprovecha', async () => {
    const { start, musicPlayer, player, openedTitles, listen } = setup();
    await start('a', 'b');
    await listen(70_000);

    musicPlayer.skip(GUILD.id);
    await flush();

    expect(player.played).toEqual(['a', 'b']);
    expect(openedTitles()).toEqual(['a', 'b']);
  });

  it('un fallo al prepararla no interrumpe la actual y se reintenta al llegar su turno', async () => {
    const { start, player, openAudio, openedTitles, listen, messages } = setup();
    await start('a', 'b');
    openAudio.mockRejectedValueOnce(new MusicError('temporal'));

    await listen(70_000);
    await listen(10_000);
    expect(player.state.status).toBe('playing');
    expect(messages.every((m) => !m.content)).toBe(true);
    expect(openAudio).toHaveBeenCalledTimes(2);

    player.end();
    await flush();
    expect(player.played).toEqual(['a', 'b']);
    expect(openedTitles()).toEqual(['a', 'b']);
  });

  it('si el audio preparado se corta mientras espera, lo abre de nuevo', async () => {
    const { start, player, stream, openedTitles, listen } = setup();
    await start('a', 'b');
    await listen(70_000);

    stream('b').destroy(new Error('ECONNRESET'));
    player.end();
    await flush();

    expect(player.played).toEqual(['a', 'b']);
    expect(openedTitles()).toEqual(['a', 'b', 'b']);
  });

  it('no prepara nada mientras suena un directo', async () => {
    const { musicPlayer, openedTitles } = setup();
    await musicPlayer.add(GUILD, async () => [track('vivo', { duration: 0, raw: { isLive: true } })]);
    await musicPlayer.add(GUILD, async () => [track('b')]);
    await musicPlayer.play(GUILD);

    await vi.advanceTimersByTimeAsync(600_000);

    expect(openedTitles()).toEqual(['vivo']);
  });
});

describe('volumen y tiempos', () => {
  it('el volumen se aplica a la actual y a las siguientes', async () => {
    const { start, musicPlayer, player } = setup();
    await start('a', 'b');

    musicPlayer.setVolume(GUILD.id, 0.2);
    expect(player.resource!.volume?.volume).toBe(0.2);
    player.end();
    await flush();

    expect(player.resource!.volume?.volume).toBe(0.2);
  });

  it('el log dice cuánto tarda cada paso', async () => {
    const { start } = setup();

    await start('a');

    const log = vi.mocked(console.log).mock.calls.flat().join('\n');
    for (const step of ['buscar', 'conectar a voz', 'abrir el audio', 'empezar a sonar']) {
      expect(log).toMatch(new RegExp(`\\[Tiempos\\] ${step}: \\d+ ms`));
    }
  });
});
