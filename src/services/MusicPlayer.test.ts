// ===== PRUEBAS: REPRODUCTOR (SIN DISCORD NI RED) =====
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AudioPlayer, AudioResource } from '@discordjs/voice';
import type { ChatInputCommandInteraction, EmbedBuilder, Guild, TextChannel } from 'discord.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicError, type IMusicService, type TrackAudio } from '@/services/YTMusicService.js';
import type { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { createTrack } from '@/structures/Track.js';
import { createResumeCommand } from '@/commands/music/resume.js';
import type { LoopMode, QueueTrack } from '@/types';

const GUILD = { id: 'guild-1' } as Guild;

function track(title: string, extra: Partial<QueueTrack> = {}): QueueTrack {
  return {
    ...createTrack({
      title,
      author: 'Artista',
      duration: 100,
      source: 'youtube_music',
      url: `https://music.youtube.com/watch?v=${title}`,
      requestedBy: 'user-1',
      requestedAt: 0,
    }),
    ...extra,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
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
  /** La canción llega a su fin: ha sonado y su stream se ha leído entero */
  end() {
    this.resource!.playbackDuration ||= 20;
    Object.defineProperty(this.resource!.playStream, 'readableEnded', { value: true });
    this.stop();
  }
  fail(error: Error) {
    this.emit('error', error);
    this.stop();
  }
}

/** Lo que el bot envía al canal de texto; solo se leen estos campos */
interface SentMessage {
  content?: string;
  embeds?: { description?: string }[];
}

function setup({ loop = 'off' as LoopMode, random = undefined as (() => number) | undefined } = {}) {
  const messages: SentMessage[] = [];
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

  const queueManager = new QueueManager();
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
    hasListeners: () => true,
    random,
    getChannel: async () =>
      ({
        isTextBased: () => true,
        send: async (message: SentMessage) => {
          messages.push(message);
        },
      }) as unknown as TextChannel,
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
    musicPlayer,
    queue,
    player,
    voiceManager,
    connection,
    openAudio,
    opened,
    manual,
    messages,
    add,
    start,
    stream,
    openedTitles,
    listen,
    queueManager,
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
    expect(messages.at(-1)?.embeds?.[0].description).toContain('[b]');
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

  it('un fallo a mitad de canción la repite una vez desde el principio y luego pasa a la siguiente', async () => {
    const { start, player, openAudio, messages, listen } = setup({ loop: 'track' });
    await start('a', 'b');
    await listen(40_000);
    const contents = () => messages.map((m) => m.content).join();

    player.fail(new Error('aborted'));
    await vi.advanceTimersByTimeAsync(2_000);

    expect(player.played).toEqual(['a', 'a']);
    expect(player.resource!.playbackDuration).toBe(0);
    expect(openAudio).toHaveBeenCalledTimes(2);
    expect(contents()).not.toContain('No se pudo');

    player.fail(new Error('aborted'));
    await flush();

    expect(player.played).toEqual(['a', 'a', 'b']);
    expect(contents()).toContain('**a**');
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

    await musicPlayer.close(GUILD.id, 'stop');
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

    await musicPlayer.close(GUILD.id, 'stop');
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

    await musicPlayer.close(GUILD.id, 'stop');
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
    const failing = musicPlayer.add(GUILD, async () => {
      throw new MusicError('temporal');
    });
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
    expect(messages.at(-1)?.content).toContain('sin permiso');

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
    ['/stop', ({ musicPlayer }) => musicPlayer.close(GUILD.id, 'stop'), ['a', 'b']],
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

describe('reintento ante un fallo temporal', () => {
  it('si el audio no abre, reintenta una vez a los 2 segundos sin avisar de fallo', async () => {
    const { add, musicPlayer, openAudio, player, messages, openedTitles } = setup();
    openAudio.mockRejectedValueOnce(new MusicError('temporal'));
    await add(['a', 'b']);

    await musicPlayer.play(GUILD);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(openAudio).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    expect(player.played).toEqual(['a']);
    expect(openedTitles()).toEqual(['a']);
    expect(openAudio).toHaveBeenCalledTimes(2);
    expect(messages.every((m) => !m.content)).toBe(true);
  });
});

describe('fallos que no se reintentan', () => {
  it.each(['definitivo', 'edad', 'cookies'] as const)(
    'un fallo de categoría %s salta en el acto y dice qué canción y por qué',
    async (category) => {
      const { add, musicPlayer, openAudio, player, messages } = setup();
      openAudio.mockRejectedValueOnce(new MusicError(category));
      await add(['a', 'b']);

      await musicPlayer.play(GUILD);
      await flush();

      expect(player.played).toEqual(['b']);
      const notice = messages.find((m) => m.content)?.content;
      expect(notice).toContain('**a**');
      expect(notice).toContain(new MusicError(category).message);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(openAudio).toHaveBeenCalledTimes(2);
    },
  );
});

describe('durante la espera del reintento', () => {
  /** `a` acaba de fallar al abrirse y espera su reintento */
  async function waiting(...titles: string[]) {
    const context = setup();
    context.openAudio.mockRejectedValueOnce(new MusicError('temporal'));
    await context.start('a', ...titles);
    return context;
  }

  it.each<[string, (context: ReturnType<typeof setup>) => unknown, string[]]>([
    ['/skip', ({ musicPlayer }) => musicPlayer.skip(GUILD.id), ['b']],
    ['/skip <posición>', ({ musicPlayer }) => musicPlayer.skip(GUILD.id, 2), ['c']],
    ['/stop', ({ musicPlayer }) => musicPlayer.close(GUILD.id, 'stop'), []],
  ])('%s actúa en el acto y el reintento no llega a ocurrir', async (_case, change, expected) => {
    const context = await waiting('b', 'c');

    await change(context);
    await flush();
    expect(context.player.played).toEqual(expected);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(context.player.played).toEqual(expected);
    // Solo el intento fallido y, si la hay, la canción a la que se saltó
    expect(context.openAudio).toHaveBeenCalledTimes(1 + expected.length);
  });

  it('/play solo añade a la cola, sin iniciar otra carga', async () => {
    const context = await waiting();

    await context.start('b');
    expect(context.openAudio).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_000);

    expect(context.player.played).toEqual(['a']);
    expect(context.queue.upcoming.map((t) => t.title)).toEqual(['b']);
  });

  it('/resume no adelanta ni duplica el reintento', async () => {
    const context = await waiting();

    context.musicPlayer.resume(GUILD.id);
    await flush();
    expect(context.openAudio).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_000);

    expect(context.openAudio).toHaveBeenCalledTimes(2);
  });
});

describe('tres fallos seguidos', () => {
  /** Las canciones de estos títulos no abren, con un fallo definitivo */
  function broken(context: ReturnType<typeof setup>, ...titles: string[]) {
    for (const title of titles) context.manual.add(title);
    const original = context.openAudio.getMockImplementation()!;
    context.openAudio.mockImplementation((requested: QueueTrack) => {
      const result = original(requested);
      if (context.manual.has(requested.title)) context.opened.at(-1)!.result.reject(new MusicError('definitivo'));
      return result;
    });
  }

  it('se detiene, conserva las pendientes, sigue conectado y lo comunica', async () => {
    const context = setup();
    broken(context, 'a', 'b', 'c');

    await context.start('a', 'b', 'c', 'd', 'e');
    await vi.advanceTimersByTimeAsync(10_000);

    expect(context.openedTitles()).toEqual(['a', 'b', 'c']);
    expect(context.player.played).toEqual([]);
    expect(context.queue.current?.title).toBe('d');
    expect(context.queue.upcoming.map((t) => t.title)).toEqual(['e']);
    expect(context.voiceManager.disconnect).not.toHaveBeenCalled();
    const last = context.messages.at(-1)?.content;
    expect(last).toContain('**c**');
    expect(last).toContain(new MusicError('definitivo').message);
    expect(last).toContain('/resume');
  });

  it('/resume continúa con las pendientes y reinicia el contador', async () => {
    const context = setup();
    broken(context, 'a', 'b', 'c', 'd', 'e', 'f');
    await context.start('a', 'b', 'c', 'd', 'e', 'f', 'g', 'h');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(context.openedTitles()).toEqual(['a', 'b', 'c']);

    expect(context.musicPlayer.resume(GUILD.id)).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);

    // Aguanta otros tres fallos antes de volver a parar
    expect(context.openedTitles()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(context.queue.current?.title).toBe('g');

    context.musicPlayer.resume(GUILD.id);
    await flush();
    expect(context.player.played).toEqual(['g']);
  });
});

describe('cuenta de fallos seguidos', () => {
  /** El siguiente audio que se abra falla sin reintento */
  const breakNext = ({ openAudio }: ReturnType<typeof setup>) =>
    openAudio.mockRejectedValueOnce(new MusicError('definitivo'));

  /** Falla la actual a mitad y también su reintento */
  async function failTwice({ player }: ReturnType<typeof setup>) {
    player.fail(new Error('aborted'));
    await vi.advanceTimersByTimeAsync(2_000);
    player.fail(new Error('aborted'));
    await flush();
  }

  it('los reintentos no suman: se detiene a la tercera canción fallida', async () => {
    const context = setup();
    await context.start('a', 'b', 'c', 'd');

    await failTwice(context);
    await failTwice(context);
    expect(context.player.played).toEqual(['a', 'a', 'b', 'b', 'c']);
    await failTwice(context);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(context.player.played).toEqual(['a', 'a', 'b', 'b', 'c', 'c']);
    expect(context.queue.current?.title).toBe('d');
    expect(context.messages.at(-1)?.content).toContain('/resume');
  });

  it('una canción que empieza y termina sin error reinicia la cuenta', async () => {
    const context = setup();
    await context.start('a', 'b', 'c', 'd', 'e', 'f');
    await failTwice(context);
    await failTwice(context);

    context.player.end(); // c termina bien
    await flush();
    await failTwice(context);
    await failTwice(context);

    expect(context.player.played.at(-1)).toBe('f');
    expect(context.player.state.status).toBe('playing');
  });

  it('empezar a sonar no basta para reiniciarla', async () => {
    const context = setup();
    await context.start('a', 'b', 'c', 'd');

    // Las tres llegan a sonar, pero fallan a mitad
    for (let i = 0; i < 3; i++) await failTwice(context);

    expect(context.player.state.status).toBe('idle');
  });

  it('saltar una canción que sonaba sin error reinicia la cuenta', async () => {
    const context = setup();
    await context.start('a', 'b', 'c', 'd', 'e', 'f');
    await failTwice(context);
    await failTwice(context);

    await context.listen(10_000);
    context.musicPlayer.skip(GUILD.id);
    await flush();
    await failTwice(context);

    expect(context.player.played.at(-1)).toBe('e');
    expect(context.player.state.status).toBe('playing');
  });

  it('si ya no queda nada, la cola simplemente termina', async () => {
    const context = setup();
    breakNext(context);
    breakNext(context);
    breakNext(context);

    await context.start('a', 'b', 'c');
    await vi.advanceTimersByTimeAsync(10_000);

    expect(context.queue.current).toBeNull();
    expect(context.messages.at(-1)?.content).toContain('**c**');
    expect(context.messages.at(-1)?.content).not.toContain('/resume');
  });
});

describe('después de la parada por fallos', () => {
  async function stopped() {
    const context = setup();
    for (let i = 0; i < 3; i++) context.openAudio.mockRejectedValueOnce(new MusicError('definitivo'));
    await context.start('a', 'b', 'c', 'd', 'e');
    await vi.advanceTimersByTimeAsync(10_000);
    return context;
  }

  /** Ejecuta /resume y devuelve la respuesta */
  async function runResume({ queueManager, musicPlayer }: ReturnType<typeof setup>) {
    let reply!: { content?: string; embeds?: EmbedBuilder[] };
    await createResumeCommand({ queueManager, musicPlayer }).execute({
      guildId: GUILD.id,
      // Quien pide el /resume está en el canal donde estaba el bot
      member: {
        voice: {
          channel: { id: 'voz-1', joinable: true, members: new Map(), permissionsFor: () => ({ has: () => true }) },
        },
      },
      client: { user: { id: 'bot' } },
      reply: async (value: typeof reply) => {
        reply = value;
      },
    } as unknown as ChatInputCommandInteraction);
    return reply;
  }

  it('el comando /resume arranca la canción que quedaba y lo confirma', async () => {
    const context = await stopped();

    const reply = await runResume(context);
    await flush();

    expect(context.player.played).toEqual(['d']);
    expect(reply.embeds?.[0]?.toJSON().description).toContain('d');
    expect((await runResume(context)).content).toContain('ya está en curso');
  });

  it('/play añade al final y arranca las pendientes en orden', async () => {
    const context = await stopped();

    await context.start('n');

    expect(context.player.played).toEqual(['d']);
    expect(context.queue.upcoming.map((t) => t.title)).toEqual(['e', 'n']);
  });

  it('/play no reinicia la cuenta: si la siguiente falla, vuelve a parar', async () => {
    const context = await stopped();
    context.openAudio.mockRejectedValueOnce(new MusicError('definitivo'));

    await context.start('n');
    await vi.advanceTimersByTimeAsync(10_000);

    expect(context.player.played).toEqual([]);
    expect(context.queue.current?.title).toBe('e');
  });

  it('/skip descarta la que quedaba primera y empieza la siguiente', async () => {
    const context = await stopped();

    context.musicPlayer.skip(GUILD.id);
    await flush();

    expect(context.player.played).toEqual(['e']);
  });
});

describe('bloqueo de YouTube', () => {
  /** `title` no abre porque YouTube limita las peticiones; los demás, sí */
  function blockOn(context: ReturnType<typeof setup>, title: string) {
    context.manual.add(title);
    return async () => {
      context.opened.at(-1)!.result.reject(new MusicError('bloqueo'));
      context.manual.delete(title);
      await flush();
    };
  }

  it('se detiene a la primera sin perder canciones ni pedir nada más, y lo explica', async () => {
    const context = setup();
    const { start, queue, openedTitles, messages, queueManager } = context;
    const block = blockOn(context, 'a');
    const started = start('a', 'b', 'c', 'd', 'e');
    await flush();
    await block();
    await started;
    await vi.advanceTimersByTimeAsync(60_000);

    expect(queue.current?.title).toBe('a');
    expect(queue.upcoming.map((t) => t.title)).toEqual(['b', 'c', 'd', 'e']);
    expect(openedTitles()).toEqual(['a']);
    expect(queueManager.getState(GUILD.id).playbackState).toBe('idle');
    expect(messages).toHaveLength(1);
    expect(messages[0]!.content).toContain('**a**');
    expect(messages[0]!.content).toContain('limitando');
    expect(messages[0]!.content).toContain('/resume');
  });

  /** Detenido en `a` por un bloqueo, con `b` y `c` pendientes */
  async function blocked() {
    const context = setup();
    context.openAudio.mockRejectedValueOnce(new MusicError('bloqueo'));
    await context.start('a', 'b', 'c');
    await flush();
    return context;
  }

  it('/resume vuelve a intentar la misma canción', async () => {
    const { musicPlayer, player, queue } = await blocked();

    expect(musicPlayer.resume(GUILD.id)).toBe(true);
    await flush();

    expect(player.played).toEqual(['a']);
    expect(queue.upcoming.map((t) => t.title)).toEqual(['b', 'c']);
  });

  it('si al reanudar sigue el bloqueo, vuelve a detenerse en la misma', async () => {
    const { musicPlayer, openAudio, queue, messages } = await blocked();
    openAudio.mockRejectedValueOnce(new MusicError('bloqueo'));

    musicPlayer.resume(GUILD.id);
    await flush();

    expect(queue.current?.title).toBe('a');
    expect(queue.length).toBe(2);
    expect(openAudio).toHaveBeenCalledTimes(2);
    expect(messages.filter((m) => m.content?.includes('/resume'))).toHaveLength(2);
  });

  it('/play solo añade a la cola, sin pedir audio', async () => {
    const { start, openAudio, player, queue } = await blocked();

    await start('n');

    expect(openAudio).toHaveBeenCalledTimes(1);
    expect(player.played).toEqual([]);
    expect(queue.upcoming.map((t) => t.title)).toEqual(['b', 'c', 'n']);
  });

  /** `a` suena y YouTube bloquea la preparación de `b` */
  async function blockedWhilePreparing(...rest: string[]) {
    const context = setup();
    const original = context.openAudio.getMockImplementation()!;
    context.openAudio.mockImplementationOnce(original);
    context.openAudio.mockRejectedValueOnce(new MusicError('bloqueo'));
    await context.start('a', 'b', ...rest);
    await context.listen(70_000);
    return context;
  }

  it('al preparar la siguiente no corta la actual; se detiene en ella al llegar su turno', async () => {
    const { player, queue, openAudio, messages, queueManager } = await blockedWhilePreparing('c');

    expect(queueManager.getState(GUILD.id).playbackState).toBe('playing');
    expect(messages.filter((m) => m.content)).toEqual([]);
    player.end();
    await flush();

    expect(player.played).toEqual(['a']);
    expect(queue.current?.title).toBe('b');
    expect(queue.upcoming.map((t) => t.title)).toEqual(['c']);
    expect(openAudio).toHaveBeenCalledTimes(2);
    expect(queueManager.getState(GUILD.id).playbackState).toBe('idle');
    expect(messages.find((m) => m.content)?.content).toContain('**b**');
  });

  it.each<[string, (context: ReturnType<typeof setup>) => unknown]>([
    ['/clear y /play', async ({ musicPlayer, add }) => (musicPlayer.clear(GUILD.id), add(['n']))],
    ['/play next', ({ add }) => add(['n'], true)],
    ['cambiar el bucle', ({ musicPlayer }) => musicPlayer.setLoopMode(GUILD.id, 'queue')],
  ])('tras bloquearse la preparación, %s no provoca otra petición', async (_case, change) => {
    const context = await blockedWhilePreparing('c');

    await change(context);
    await context.listen(5_000);
    context.player.end();
    await flush();

    expect(context.openAudio).toHaveBeenCalledTimes(2);
    expect(context.player.played).toEqual(['a']);
  });

  it('si la actual termina con la preparación aún abriéndose y llega el bloqueo, no la abre otra vez', async () => {
    const context = setup();
    const { start, listen, player, queue, openAudio } = context;
    const block = blockOn(context, 'b');
    await start('a', 'b');
    await listen(70_000);

    player.end();
    await block();

    expect(queue.current?.title).toBe('b');
    expect(openAudio).toHaveBeenCalledTimes(2);
  });

  it('un corte de la actual con un bloqueo pendiente no se reintenta y la conserva', async () => {
    const { player, queue, openAudio, messages } = await blockedWhilePreparing();

    player.fail(new Error('corte'));
    await vi.advanceTimersByTimeAsync(10_000);

    expect(queue.current?.title).toBe('a');
    expect(queue.length).toBe(1);
    expect(openAudio).toHaveBeenCalledTimes(2);
    expect(messages.find((m) => m.content)?.content).toContain('limitando');
  });

  it('/resume tras la parada por una preparación bloqueada la vuelve a pedir', async () => {
    const { musicPlayer, player } = await blockedWhilePreparing();
    player.end();
    await flush();

    musicPlayer.resume(GUILD.id);
    await flush();

    expect(player.played).toEqual(['a', 'b']);
  });

  it('/skip es una petición expresa: prueba la siguiente', async () => {
    const { musicPlayer, player } = await blocked();

    musicPlayer.skip(GUILD.id);
    await flush();

    expect(player.played).toEqual(['b']);
  });

  it('si la cola termina con un bloqueo pendiente, lo siguiente que se pide suena', async () => {
    const context = await blockedWhilePreparing();
    context.musicPlayer.clear(GUILD.id);
    context.player.end();
    await flush();

    await context.start('n');

    expect(context.player.played).toEqual(['a', 'n']);
  });

  it('un bloqueo en el reintento de un fallo temporal también detiene', async () => {
    const { start, openAudio, queue, player } = setup();
    openAudio.mockRejectedValueOnce(new MusicError('temporal'));
    openAudio.mockRejectedValueOnce(new MusicError('bloqueo'));
    await start('a', 'b');

    await vi.advanceTimersByTimeAsync(10_000);

    expect(queue.current?.title).toBe('a');
    expect(player.played).toEqual([]);
    expect(openAudio).toHaveBeenCalledTimes(2);
  });
});

describe('lo que no cuenta como fallo de canción', () => {
  it('los fallos al conectar a voz se explican, no gastan canciones ni suman', async () => {
    const context = setup();
    for (let i = 0; i < 3; i++) context.voiceManager.connect.mockRejectedValueOnce(new Error('sin permiso'));
    await context.add(['a', 'b', 'c', 'd']);

    for (let i = 0; i < 3; i++) await context.musicPlayer.play(GUILD);
    expect(context.queue.current?.title).toBe('a');
    expect(context.queue.length).toBe(3);
    expect(context.messages.filter((m) => m.content?.includes('sin permiso'))).toHaveLength(3);

    // Si hubieran sumado, el primer fallo de canción detendría la reproducción
    context.openAudio.mockRejectedValueOnce(new MusicError('definitivo'));
    await context.musicPlayer.play(GUILD);
    await flush();
    expect(context.player.played).toEqual(['b']);
  });

  it('un fallo al preparar la siguiente no gasta su reintento', async () => {
    const context = setup();
    await context.start('a', 'b');
    context.openAudio
      .mockRejectedValueOnce(new MusicError('temporal')) // preparación de b
      .mockRejectedValueOnce(new MusicError('temporal')); // b en su turno

    await context.listen(70_000);
    context.player.end();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(context.player.played).toEqual(['a', 'b']);
    expect(context.messages.every((m) => !m.content)).toBe(true);
  });
});

describe('cierre de sesión', () => {
  it.each(['stop', 'idle', 'empty-channel', 'kicked', 'connection-lost', 'shutdown'] as const)(
    'con motivo «%s» corta el audio, desconecta y olvida cola, volumen y bucle',
    async (reason) => {
      const { musicPlayer, start, player, voiceManager, queueManager } = setup({ loop: 'queue' });
      await start('a', 'b');
      musicPlayer.setVolume(GUILD.id, 0.9);

      await musicPlayer.close(GUILD.id, reason);

      expect(player.state.status).toBe('idle');
      expect(voiceManager.disconnect).toHaveBeenCalledWith(GUILD.id);
      const queue = queueManager.getQueue(GUILD.id);
      expect(queue.current).toBeNull();
      expect(queue.length).toBe(0);
      expect(queue.loopMode).toBe('off');
      expect(queue.volume).toBe(0.5);
    },
  );

  it('no deja temporizadores vivos: ni reintento, ni preparación, ni inactividad', async () => {
    const context = setup();
    await context.start('a', 'b');
    context.queueManager.getState(GUILD.id).updateVoiceState({ connected: true });
    context.player.fail(new Error('aborted')); // queda esperando el reintento

    await context.musicPlayer.close(GUILD.id, 'stop');

    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(context.player.played).toEqual(['a']);
  });

  it('destruye el audio ya preparado de la siguiente', async () => {
    const context = setup();
    await context.start('a', 'b');
    await context.listen(70_000);

    await context.musicPlayer.close(GUILD.id, 'stop');
    await flush();

    expect(context.stream('b').destroyed).toBe(true);
  });

  it('avisa solo si se perdió la conexión, y una sola vez aunque se cierre dos veces', async () => {
    const context = setup();
    await context.start('a');
    await flush();
    context.messages.length = 0;

    await Promise.all([
      context.musicPlayer.close(GUILD.id, 'connection-lost'),
      context.musicPlayer.close(GUILD.id, 'connection-lost'),
    ]);

    expect(context.messages).toHaveLength(1);
    expect(context.messages[0].content).toContain('conexión de voz');
  });

  it('cerrar con otro motivo no dice nada en el canal', async () => {
    const context = setup();
    await context.start('a');
    await flush();
    context.messages.length = 0;

    await context.musicPlayer.close(GUILD.id, 'kicked');

    expect(context.messages).toEqual([]);
  });

  it('cerrar mientras conecta a voz no empieza nada', async () => {
    const context = setup();
    context.connection.manual = true;
    await context.add(['a']);
    const playing = context.musicPlayer.play(GUILD);

    await context.musicPlayer.close(GUILD.id, 'stop');
    context.connection.pending.resolve();
    await playing;

    expect(context.player.played).toEqual([]);
    expect(context.voiceManager.getPlayer()).toBeUndefined();
  });

  it('cerrarlas todas cierra cada servidor con estado', async () => {
    const context = setup();
    await context.start('a');
    context.queueManager.getState('guild-2').setTextChannelId('texto-2');

    await context.musicPlayer.closeAll('shutdown');

    expect(context.queueManager.getAllStates().size).toBe(0);
    expect(context.voiceManager.disconnect).toHaveBeenCalledWith('guild-2');
  });
});

const upcomingTitles = (queue: { upcoming: readonly QueueTrack[] }) => queue.upcoming.map((t) => t.title);

describe('quitar una pendiente', () => {
  it('quitar la siguiente preparada descarta su audio, prepara la nueva y suena esta', async () => {
    const { start, musicPlayer, player, queue, stream, openedTitles, listen } = setup();
    await start('a', 'b', 'c');
    await listen(70_000);
    const prepared = stream('b');

    expect(musicPlayer.remove(GUILD.id, 1)?.title).toBe('b');
    await flush();

    expect(prepared.destroyed).toBe(true);
    expect(openedTitles()).toEqual(['a', 'b', 'c']);
    expect(player.played).toEqual(['a']);
    player.end();
    await flush();
    expect(player.played).toEqual(['a', 'c']);
    expect(openedTitles()).toEqual(['a', 'b', 'c']);
    expect(upcomingTitles(queue)).toEqual([]);
  });

  it('antes del margen no abre nada y prepara la nueva siguiente a su tiempo', async () => {
    const { start, musicPlayer, openedTitles, listen } = setup();
    await start('a', 'b', 'c');
    await listen(50_000);

    musicPlayer.remove(GUILD.id, 1);
    await listen(19_000);
    expect(openedTitles()).toEqual(['a']);

    await listen(1_000);
    expect(openedTitles()).toEqual(['a', 'c']);
  });

  it('quitar otra que no es la siguiente conserva el audio preparado', async () => {
    const { start, musicPlayer, stream, openedTitles, listen } = setup();
    await start('a', 'b', 'c');
    await listen(70_000);

    musicPlayer.remove(GUILD.id, 2);
    await flush();

    expect(stream('b').destroyed).toBe(false);
    expect(openedTitles()).toEqual(['a', 'b']);
  });

  it('una posición inexistente devuelve null sin tocar la cola ni el audio preparado', async () => {
    const { start, musicPlayer, queue, stream, openedTitles, listen } = setup();
    await start('a', 'b');
    await listen(70_000);

    expect(musicPlayer.remove(GUILD.id, 2)).toBeNull();
    await flush();

    expect(upcomingTitles(queue)).toEqual(['b']);
    expect(stream('b').destroyed).toBe(false);
    expect(openedTitles()).toEqual(['a', 'b']);
  });

  it('con la misma pista repetida, quitar una copia conserva el audio si la siguiente sigue siendo ella', async () => {
    const { musicPlayer, player, opened, listen, openedTitles } = setup();
    const repeated = track('b');
    for (const item of [track('a'), repeated, repeated, track('c')]) await musicPlayer.add(GUILD, async () => [item]);
    await musicPlayer.play(GUILD);
    await listen(70_000);

    musicPlayer.remove(GUILD.id, 1);
    await flush();
    expect(opened[1]!.stream.destroyed).toBe(false);
    player.end();
    await flush();

    expect(player.played).toEqual(['a', 'b']);
    expect(openedTitles()).toEqual(['a', 'b']);
  });

  it('durante la espera del reintento no corta el reintento ni pide la quitada', async () => {
    const { musicPlayer, openAudio, player, openedTitles, start } = setup();
    openAudio.mockRejectedValueOnce(new MusicError('temporal'));
    await start('a', 'b', 'c');

    musicPlayer.remove(GUILD.id, 1);
    await vi.advanceTimersByTimeAsync(2_000);

    expect(player.played).toEqual(['a']);
    expect(openedTitles()).toEqual(['a']);
  });

  it('en bucle de pista la siguiente sigue siendo la actual: no descarta nada', async () => {
    const { start, musicPlayer, stream, openedTitles, listen } = setup({ loop: 'track' });
    await start('a', 'b');
    await listen(70_000);
    const prepared = stream('a');

    musicPlayer.remove(GUILD.id, 1);
    await flush();

    expect(prepared.destroyed).toBe(false);
    expect(openedTitles()).toEqual(['a', 'a']);
  });

  it('en bucle de cola, al quitar la única pendiente se prepara la actual y la quitada no vuelve', async () => {
    const { start, musicPlayer, player, stream, listen } = setup({ loop: 'queue' });
    await start('a', 'b');
    await listen(70_000);
    const prepared = stream('b');

    musicPlayer.remove(GUILD.id, 1);
    await flush();
    player.end();
    await flush();

    expect(prepared.destroyed).toBe(true);
    expect(player.played).toEqual(['a', 'a']);
  });

  it('tras la parada por tres fallos no pide audio', async () => {
    const { start, musicPlayer, openAudio, queue } = setup();
    for (let i = 0; i < 3; i++) openAudio.mockRejectedValueOnce(new MusicError('definitivo'));
    await start('a', 'b', 'c', 'd', 'e');
    await flush();
    const calls = openAudio.mock.calls.length;

    musicPlayer.remove(GUILD.id, 1);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(queue.current?.title).toBe('d');
    expect(upcomingTitles(queue)).toEqual([]);
    expect(openAudio).toHaveBeenCalledTimes(calls);
  });
});

describe('quitar con un bloqueo de YouTube', () => {
  /** `a` suena y YouTube bloquea la preparación de `b` */
  async function blockedWhilePreparing() {
    const context = setup();
    const original = context.openAudio.getMockImplementation()!;
    context.openAudio.mockImplementationOnce(original);
    context.openAudio.mockRejectedValueOnce(new MusicError('bloqueo'));
    await context.start('a', 'b', 'c');
    await context.listen(70_000);
    return context;
  }

  it('quitar la canción cuya preparación se bloqueó no provoca otra petición: se detiene en la nueva', async () => {
    const { musicPlayer, player, queue, openAudio, messages } = await blockedWhilePreparing();

    musicPlayer.remove(GUILD.id, 1);
    await flush();
    player.end();
    await flush();

    expect(openAudio).toHaveBeenCalledTimes(2);
    expect(player.played).toEqual(['a']);
    expect(queue.current?.title).toBe('c');
    expect(messages.find((m) => m.content)?.content).toContain('**c**');
  });

  it('detenida por el bloqueo, quitar no pide nada y /resume reintenta la actual', async () => {
    const { musicPlayer, player, openAudio } = await blockedWhilePreparing();
    player.end();
    await flush();

    musicPlayer.remove(GUILD.id, 1);
    await flush();
    expect(openAudio).toHaveBeenCalledTimes(2);

    musicPlayer.resume(GUILD.id);
    await flush();
    expect(player.played).toEqual(['a', 'b']);
  });
});

describe('mezclar las pendientes', () => {
  // Con azar 0, [b, c, d] queda [c, d, b]; rozando el 1, no cambia
  const rotate = () => 0;
  const keep = () => 0.999999;

  it('descarta el audio preparado si cambia la siguiente y suena la que muestra la cola', async () => {
    const { start, musicPlayer, player, queue, stream, openedTitles, listen } = setup({ random: rotate });
    await start('a', 'b', 'c', 'd');
    await listen(70_000);
    const prepared = stream('b');

    expect(musicPlayer.shuffle(GUILD.id)).toBe(3);
    await flush();

    expect(upcomingTitles(queue)).toEqual(['c', 'd', 'b']);
    expect(prepared.destroyed).toBe(true);
    expect(player.played).toEqual(['a']);
    expect(openedTitles()).toEqual(['a', 'b', 'c']);
    player.end();
    await flush();
    expect(player.played).toEqual(['a', 'c']);
    expect(openedTitles()).toEqual(['a', 'b', 'c']);
  });

  it('conserva el audio preparado si la siguiente no cambia', async () => {
    const { start, musicPlayer, stream, openedTitles, listen } = setup({ random: keep });
    await start('a', 'b', 'c', 'd');
    await listen(70_000);

    musicPlayer.shuffle(GUILD.id);
    await flush();

    expect(stream('b').destroyed).toBe(false);
    expect(openedTitles()).toEqual(['a', 'b']);
  });

  it.each([[['a']], [['a', 'b']]])('con menos de dos pendientes (%j) no toca el audio preparado', async (titles) => {
    const { start, musicPlayer, opened, listen } = setup({ random: rotate });
    await start(...titles);
    await listen(70_000);

    expect(musicPlayer.shuffle(GUILD.id)).toBe(titles.length - 1);
    await flush();

    expect(opened).toHaveLength(titles.length);
    expect(opened.every((o) => !o.stream.destroyed)).toBe(true);
  });

  it('en bucle de pista no descarta la actual preparada', async () => {
    const { start, musicPlayer, stream, listen } = setup({ loop: 'track', random: rotate });
    await start('a', 'b', 'c');
    await listen(70_000);

    musicPlayer.shuffle(GUILD.id);
    await flush();

    expect(stream('a').destroyed).toBe(false);
  });

  it('en bucle de cola, la actual se suma al final de la mezcla al terminar', async () => {
    const { start, musicPlayer, player, queue } = setup({ loop: 'queue', random: rotate });
    await start('a', 'b', 'c', 'd');

    musicPlayer.shuffle(GUILD.id);
    player.end();
    await flush();

    expect(player.played).toEqual(['a', 'c']);
    expect(upcomingTitles(queue)).toEqual(['d', 'b', 'a']);
  });

  it('tras bloquearse la preparación, no provoca otra petición', async () => {
    const context = setup({ random: rotate });
    const original = context.openAudio.getMockImplementation()!;
    context.openAudio.mockImplementationOnce(original);
    context.openAudio.mockRejectedValueOnce(new MusicError('bloqueo'));
    await context.start('a', 'b', 'c', 'd');
    await context.listen(70_000);

    context.musicPlayer.shuffle(GUILD.id);
    await context.listen(5_000);
    context.player.end();
    await flush();

    expect(context.openAudio).toHaveBeenCalledTimes(2);
    expect(context.queue.current?.title).toBe('c');
    expect(context.musicPlayer.isStoppedByBlock(GUILD.id)).toBe(true);
  });
});
