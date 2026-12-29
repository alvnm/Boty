// ===== PRUEBAS: /play DE PRINCIPIO A FIN (SIN DISCORD NI RED) =====
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AudioPlayer, AudioResource } from '@discordjs/voice';
import {
  MessageFlags,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type EmbedBuilder,
  type TextChannel,
} from 'discord.js';
import { createPlayCommand } from '@/commands/music/play.js';
import { YTMusicService, type YoutubeClient } from '@/services/YTMusicService.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { MusicError, type AudioFormatKind, type IMusicService } from '@/services/YTMusicService.js';
import { createTrack } from '@/structures/Track.js';
import type { CommandModule } from '@/types/command.js';
import type { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';

/** Lo que el bot responde o envía a Discord; solo se leen estos campos */
interface SentPayload {
  content?: string;
  flags?: number;
  embeds?: EmbedBuilder[];
}

function songs(count: number) {
  return Array.from({ length: count }, (_, i) =>
    createTrack({
      title: `Canción ${i + 1}`,
      author: 'Artista',
      duration: 100,
      source: 'youtube_music',
      url: `https://music.youtube.com/watch?v=aaaaaaaaaa${i}`,
      requestedBy: 'user-1',
      requestedAt: 0,
    }),
  );
}

function setup({ format = 'webm-opus' as AudioFormatKind, maxQueueSize = 200, allowed = true } = {}) {
  const steps: string[] = [];
  const resources: AudioResource[] = [];
  const replies: SentPayload[] = [];
  const messages: SentPayload[] = [];

  const musicService = {
    initialize: vi.fn(async () => {}),
    search: vi.fn(async () => {
      steps.push('buscar');
      return songs(3);
    }),
    resolveUrl: vi.fn(async () => {
      steps.push('resolver');
      return songs(1);
    }),
    suggest: vi.fn(async () => songs(3)),
    openAudio: vi.fn(async () => {
      steps.push('abrir');
      return { stream: new PassThrough(), format };
    }),
  } satisfies IMusicService;

  const queueManager = new QueueManager({ maxQueueSize });

  const player = Object.assign(new EventEmitter(), {
    state: { status: 'idle' },
    play: (resource: AudioResource) => {
      steps.push('reproducir');
      resources.push(resource);
    },
  });
  let connected = false;
  const voiceManager = {
    disconnect: vi.fn(async () => {}),
    getPlayer: () => (connected ? player : undefined),
    connect: vi.fn(async (_guild: unknown, channelId: string) => {
      steps.push('conectar');
      connected = true;
      queueManager.getState('guild-1').updateVoiceState({ connected: true, channelId });
      return player;
    }),
  };

  const musicPlayer = new MusicPlayer({
    queueManager,
    voiceManager: voiceManager as unknown as VoiceConnectionManager,
    musicService,
    hasListeners: () => true,
    getChannel: async () =>
      ({
        isTextBased: () => true,
        send: async (message: SentPayload) => {
          messages.push(message);
        },
      }) as unknown as TextChannel,
  });

  const playCommand = createPlayCommand({ musicService, queueManager, musicPlayer });

  const play = async (
    query: string,
    {
      next = false,
      inVoice = true,
      confirm = async () => {},
      channelId = 'voz-1',
      full = false,
      canMove = false,
      joinable = undefined as boolean | undefined,
      botInside = false,
    } = {},
  ) => {
    const channel = {
      id: channelId,
      full,
      joinable: joinable ?? (!full || canMove),
      members: new Map(botInside ? [['bot', {}]] : []),
      permissionsFor: () => ({ has: (flag: unknown) => (flag === 'MoveMembers' ? canMove : allowed) }),
    };
    await playCommand.execute({
      options: { getString: () => query, getBoolean: () => next },
      member: { voice: { channel: inVoice ? channel : null } },
      client: { user: { id: 'bot' } },
      user: { id: 'user-1' },
      guildId: 'guild-1',
      guild: { id: 'guild-1' },
      channelId: 'texto-1',
      deferReply: async () => {
        steps.push('confirmar');
        await confirm();
      },
      reply: async (reply: SentPayload) => {
        replies.push(reply);
      },
      editReply: async (reply: SentPayload) => {
        replies.push(reply);
      },
    } as unknown as ChatInputCommandInteraction);
  };

  return { play, steps, resources, replies, messages, musicService, voiceManager, queueManager, player, musicPlayer };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('DISCORD_TOKEN', 'prueba');
  vi.stubEnv('DISCORD_CLIENT_ID', '123456789012345678');
  vi.stubEnv('DEFAULT_VOLUME', '0.5');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('primer /play con la cola vacía', () => {
  it('añade una sola canción, entra al canal, abre el audio y reproduce', async () => {
    const { play, steps, resources, queueManager, voiceManager } = setup();

    await play('Simon & Garfunkel');

    expect(steps).toEqual(['confirmar', 'buscar', 'conectar', 'abrir', 'reproducir']);
    expect(voiceManager.connect).toHaveBeenCalledWith({ id: 'guild-1' }, 'voz-1');
    expect(resources).toHaveLength(1);
    const queue = queueManager.getQueue('guild-1');
    expect(queue.length).toBe(0);
    expect(queue.current?.title).toBe('Canción 1');
  });

  it('con una URL añade ese video', async () => {
    const { play, steps } = setup();

    await play('https://music.youtube.com/watch?v=aaaaaaaaaa0');

    expect(steps).toEqual(['confirmar', 'resolver', 'conectar', 'abrir', 'reproducir']);
  });

  it('rechaza las URL que no son de YouTube', async () => {
    const { play, steps, replies, musicService } = setup();
    musicService.resolveUrl.mockImplementationOnce(async () => {
      steps.push('resolver');
      throw new MusicError(
        'definitivo',
        undefined,
        'URL no admitida: solo videos y playlists de YouTube y YouTube Music.',
      );
    });

    await play('https://open.spotify.com/track/abc');

    expect(steps).toEqual(['confirmar', 'resolver']);
    expect(replies.at(-1)?.content).toBe('❌ URL no admitida: solo videos y playlists de YouTube y YouTube Music.');
  });

  // Con volumen, @discordjs/voice decodifica también WebM/Opus con FFmpeg
  it.each(['webm-opus', 'other'] as const)('prepara %s con control de volumen', async (format) => {
    const { play, resources } = setup({ format });

    await play('cancion');

    expect(resources[0].edges.map((edge) => edge.type)).toEqual(['ffmpeg pcm', 'volume transformer', 'opus encoder']);
    expect(resources[0].volume?.volume).toBe(0.5);
  });
});

/** Deja que se resuelvan las promesas pendientes */
const flush = () => vi.advanceTimersByTimeAsync(0);

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const titles = (queueManager: QueueManager) => {
  const { current, upcoming } = queueManager.getQueue('guild-1');
  return [current, ...upcoming].map((track) => track?.title);
};

describe('orden de los pasos', () => {
  it('no resuelve nada hasta que Discord ha recibido la confirmación', async () => {
    const { play, steps } = setup();
    const ack = deferred();

    const playing = play('cancion', { confirm: () => ack.promise });
    await flush();
    expect(steps).toEqual(['confirmar']);

    ack.resolve();
    await playing;
    expect(steps).toEqual(['confirmar', 'buscar', 'conectar', 'abrir', 'reproducir']);
  });

  it.each([
    ['no está en un canal de voz', { inVoice: false }, true, 'canal de voz'],
    ['falta permiso para entrar o hablar', {}, false, 'permiso para entrar o hablar'],
  ])('rechaza antes de confirmar y en efímero a quien %s', async (_case, options, allowed, message) => {
    const { play, steps, replies } = setup({ allowed });

    await play('cancion', options);

    // Sin confirmar nada: la respuesta efímera ya cuenta como confirmación
    expect(steps).toEqual([]);
    expect(replies.at(-1)?.content).toContain(message);
    expect(replies.at(-1)?.flags).toBe(MessageFlags.Ephemeral);
  });

  it('con algo sonando solo añade', async () => {
    const { play, steps } = setup();
    await play('cancion');
    steps.length = 0;

    await play('otra');

    expect(steps).toEqual(['confirmar', 'buscar']);
  });

  it('respeta el orden de llegada aunque la segunda confirmación llegue antes', async () => {
    const { play, musicService, queueManager } = setup();
    // La segunda busca antes: la respuesta depende de lo pedido, no del orden de las búsquedas
    musicService.search.mockImplementation(async (...args: unknown[]) => [
      { ...songs(1)[0], id: String(args[0]), title: String(args[0]) },
    ]);
    const ack = deferred();

    const first = play('primera', { confirm: () => ack.promise });
    const second = play('segunda');
    await flush();
    ack.resolve();
    await Promise.all([first, second]);

    expect(titles(queueManager)).toEqual(['primera', 'segunda']);
  });

  it('/stop mientras se confirma descarta la petición', async () => {
    const { play, musicPlayer, queueManager, replies, voiceManager } = setup();
    const ack = deferred();

    const playing = play('cancion', { confirm: () => ack.promise });
    await flush(); // la petición ya espera la confirmación
    await musicPlayer.close('guild-1', 'stop');
    ack.resolve();
    await playing;

    expect(queueManager.getQueue('guild-1').current).toBeNull();
    expect(voiceManager.connect).not.toHaveBeenCalled();
    expect(replies.at(-1)?.content).toContain('/stop');
  });
});

describe('qué se añade', () => {
  const PLAYLIST = 'https://www.youtube.com/playlist?list=PLabcdefghijklmnop';

  it('una playlist entra entera, en orden, y empieza la primera', async () => {
    const { play, musicService, queueManager, replies, resources } = setup();
    musicService.resolveUrl.mockResolvedValueOnce(songs(3));

    await play(PLAYLIST);

    expect(titles(queueManager)).toEqual(['Canción 1', 'Canción 2', 'Canción 3']);
    expect(resources).toHaveLength(1);
    expect(replies.at(-1)?.embeds?.[0].data.title).toContain('3 canciones');
    expect(replies.at(-1)?.embeds?.[0].data.description).not.toContain('no caben');
  });

  it('si no caben todas, dice cuántas entraron', async () => {
    const { play, musicService, queueManager, replies } = setup({ maxQueueSize: 2 });
    musicService.resolveUrl.mockResolvedValueOnce(songs(5));

    await play(PLAYLIST);

    // La actual no cuenta para el límite
    expect(titles(queueManager)).toEqual(['Canción 1', 'Canción 2', 'Canción 3']);
    expect(replies.at(-1)?.embeds?.[0].data.description).toContain('Han entrado 3 de 5');
  });

  /** Servicio real sobre un cliente que corta en `limit`, como hace la librería */
  function serviceWithPlaylist(size: number, maxQueueSize: number) {
    const getPlaylist = vi.fn(async (_playlist: string, { limit }: { limit?: number } = {}) => ({
      videoCount: size,
      videos: songs(size)
        .slice(0, limit)
        .map((song) => ({
          id: new URL(song.url).searchParams.get('v')!,
          title: song.title,
          author: { name: song.author },
          lengthSeconds: song.duration,
          thumbnails: [],
          isLive: false,
        })),
    }));
    const createClient = () => ({ getPlaylist }) as unknown as YoutubeClient;
    return new YTMusicService({ createClient, maxQueueSize });
  }

  it.each([
    ['tiene una más de las que caben', 4],
    ['es mucho más larga', 9],
  ])('si solo se lee parte de la lista porque %s, avisa sin dar un total', async (_case, size) => {
    const { play, musicService, queueManager, replies } = setup({ maxQueueSize: 2 });
    const service = serviceWithPlaylist(size, 2);
    musicService.resolveUrl.mockImplementationOnce(() => service.resolveUrl(PLAYLIST, 'user-1'));

    await play(PLAYLIST);

    expect(titles(queueManager)).toEqual(['Canción 1', 'Canción 2', 'Canción 3']);
    const description = replies.at(-1)?.embeds?.[0].data.description;
    expect(description).toContain('el resto no cabe');
    expect(description).not.toMatch(/\d+ de \d+/);
  });

  it('si la lista llena justo la cola, no avisa', async () => {
    const { play, musicService, queueManager, replies } = setup({ maxQueueSize: 2 });
    const service = serviceWithPlaylist(3, 2);
    musicService.resolveUrl.mockImplementationOnce(() => service.resolveUrl(PLAYLIST, 'user-1'));

    await play(PLAYLIST);

    expect(titles(queueManager)).toEqual(['Canción 1', 'Canción 2', 'Canción 3']);
    expect(replies.at(-1)?.embeds?.[0].data.description).not.toContain('no cabe');
  });

  it.each([
    ['una canción', 1, ['nueva 1']],
    ['una playlist, en su orden', 2, ['nueva 1', 'nueva 2']],
  ])('next coloca después de la actual %s', async (_case, count, added) => {
    const { play, musicService, queueManager, replies } = setup();
    musicService.resolveUrl.mockResolvedValueOnce(songs(3));
    await play(PLAYLIST);
    musicService.resolveUrl.mockResolvedValueOnce(
      songs(count).map((song, i) => ({ ...song, title: `nueva ${i + 1}` })),
    );

    await play(PLAYLIST, { next: true });

    expect(titles(queueManager)).toEqual(['Canción 1', ...added, 'Canción 2', 'Canción 3']);
    expect(replies.at(-1)?.embeds?.[0].data.title).toContain('como siguiente');
  });

  it('con la cola llena lo dice', async () => {
    const { play, replies } = setup({ maxQueueSize: 1 });
    await play('uno');
    await play('dos');

    await play('tres');

    expect(replies.at(-1)?.content).toContain('llena');
  });

  it.each([
    ['cancion', 'search'],
    [PLAYLIST, 'resolveUrl'],
  ] as const)('avisa si no hay resultados: %s', async (query, operation) => {
    const { play, musicService, replies, voiceManager } = setup();
    musicService[operation].mockResolvedValueOnce([]);

    await play(query);

    expect(replies.at(-1)?.content).toContain('No se encontraron resultados');
    expect(voiceManager.connect).not.toHaveBeenCalled();
  });

  it('una URL sin protocolo no se busca como texto', async () => {
    const { play, musicService } = setup();

    await play('youtu.be/aaaaaaaaaa0');

    expect(musicService.resolveUrl).toHaveBeenCalledWith('youtu.be/aaaaaaaaaa0', 'user-1');
    expect(musicService.search).not.toHaveBeenCalled();
  });
});

describe('fallos', () => {
  it('avisa en el canal de texto con el motivo si no se puede abrir el audio', async () => {
    const { play, musicService, messages } = setup();
    musicService.openAudio.mockRejectedValueOnce(new MusicError('edad'));

    await play('cancion');

    expect(messages.at(-1)?.content).toContain('Canción 1');
    expect(messages.at(-1)?.content).toContain('restricción de edad');
  });

  it('muestra un mensaje claro si la búsqueda falla', async () => {
    const { play, musicService, replies, voiceManager } = setup();
    musicService.search.mockRejectedValueOnce(new MusicError('bloqueo'));

    await play('cancion');

    expect(replies.at(-1)?.content).toContain('YouTube está limitando');
    expect(voiceManager.connect).not.toHaveBeenCalled();
  });

  it('detenido por un bloqueo, añade a la cola y recuerda que /resume continúa', async () => {
    const { play, musicService, replies } = setup();
    musicService.openAudio.mockRejectedValueOnce(new MusicError('bloqueo'));
    await play('cancion');

    await play('cancion');

    expect(replies.at(-1)?.embeds?.[0]?.toJSON().description).toContain('/resume');
    expect(musicService.openAudio).toHaveBeenCalledTimes(1);
  });

  it('si el audio se corta dos veces mientras suena, reintenta y después avisa', async () => {
    const { play, player, messages, steps } = setup();
    await play('cancion');

    player.emit('error', new Error('aborted'));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(steps.filter((step) => step === 'reproducir')).toHaveLength(2);

    player.emit('error', new Error('aborted'));
    await vi.advanceTimersByTimeAsync(0);

    expect(messages.at(-1)?.content).toContain('fallo temporal');
  });
});

describe('autocompletado', () => {
  /** Interacción de autocompletado con el texto dado y un `respond` que el test controla */
  function autocompletion(value: string, respond = vi.fn<(choices: unknown) => Promise<void>>(async () => {})) {
    const interaction = {
      options: { getFocused: () => ({ name: 'query', value }) },
      user: { id: 'user-1' },
      respond,
    } as unknown as AutocompleteInteraction;
    return { interaction, respond };
  }

  /** Deja que se ejecuten las continuaciones pendientes */
  const flush = () => vi.advanceTimersByTimeAsync(0);

  /** Se crea en cada caso con su servicio de música */
  let playCommand: CommandModule;

  function useSuggestions(musicService: IMusicService) {
    // El autocompletado solo usa el servicio de música
    playCommand = createPlayCommand({ musicService, queueManager: undefined!, musicPlayer: undefined! });
  }

  it('con menos de 2 caracteres responde vacío sin buscar', async () => {
    const suggest = vi.fn(async () => songs(3));
    useSuggestions({ suggest } as unknown as IMusicService);
    const { interaction, respond } = autocompletion('  a ');

    await playCommand.autocomplete!(interaction);

    expect(respond).toHaveBeenCalledExactlyOnceWith([]);
    expect(suggest).not.toHaveBeenCalled();
  });

  it.each([
    'https://music.youtube.com/watch?v=aaaaaaaaaa0',
    'youtu.be/aaaaaaaaaa0',
    'www.youtube.com/watch?v=aaaaaaaaaa0',
  ])('con la URL %s responde vacío sin buscar', async (url) => {
    const suggest = vi.fn(async () => songs(3));
    useSuggestions({ suggest } as unknown as IMusicService);
    const { interaction, respond } = autocompletion(url);

    await playCommand.autocomplete!(interaction);

    expect(respond).toHaveBeenCalledExactlyOnceWith([]);
    expect(suggest).not.toHaveBeenCalled();
  });

  it('responde con nombre y URL, y como mucho 25 sugerencias', async () => {
    const suggest = vi.fn(async () => songs(30));
    useSuggestions({ suggest } as unknown as IMusicService);
    const { interaction, respond } = autocompletion('  cancion  ');

    await playCommand.autocomplete!(interaction);

    expect(suggest).toHaveBeenCalledWith('cancion', 'user-1', 5);
    const choices = respond.mock.calls[0][0] as { name: string; value: string }[];
    expect(choices).toHaveLength(25);
    expect(choices[0]).toEqual({ name: 'Canción 1 - Artista', value: 'https://music.youtube.com/watch?v=aaaaaaaaaa0' });
  });

  it('recorta el nombre a 100 caracteres y omite las sugerencias con una URL de más de 100', async () => {
    const longTitle = createTrack({
      title: 'T'.repeat(150),
      author: 'Artista',
      duration: 100,
      source: 'youtube_music',
      url: 'https://music.youtube.com/watch?v=corta',
      requestedBy: 'user-1',
      requestedAt: 0,
    });
    const longUrl = createTrack({
      title: 'Larga',
      author: 'Artista',
      duration: 100,
      source: 'youtube',
      url: `https://www.youtube.com/watch?v=${'a'.repeat(100)}`,
      requestedBy: 'user-1',
      requestedAt: 0,
    });
    useSuggestions({ suggest: vi.fn(async () => [longTitle, longUrl]) } as unknown as IMusicService);
    const { interaction, respond } = autocompletion('texto');

    await playCommand.autocomplete!(interaction);

    const choices = respond.mock.calls[0][0] as { name: string; value: string }[];
    expect(choices).toHaveLength(1);
    expect(choices[0].name).toHaveLength(100);
    expect(choices[0].name.endsWith('…')).toBe(true);
    expect(choices[0].value).toBe('https://music.youtube.com/watch?v=corta');
  });

  it('si la búsqueda falla responde una sola vez y vacío', async () => {
    useSuggestions({
      suggest: vi.fn(async () => {
        throw new Error('fallo');
      }),
    } as unknown as IMusicService);
    const { interaction, respond } = autocompletion('cancion');

    await playCommand.autocomplete!(interaction);

    expect(respond).toHaveBeenCalledExactlyOnceWith([]);
  });

  it('si responder falla no reintenta ni deja escapar el error', async () => {
    useSuggestions({ suggest: vi.fn(async () => songs(2)) } as unknown as IMusicService);
    const respond = vi.fn<(choices: unknown) => Promise<void>>(async () => {
      throw new Error('Unknown interaction');
    });
    const { interaction } = autocompletion('cancion', respond);

    await expect(playCommand.autocomplete!(interaction)).resolves.toBeUndefined();

    expect(respond).toHaveBeenCalledTimes(1);
  });

  describe('con una búsqueda real que llega tarde', () => {
    /** Cliente de YouTube cuyas búsquedas el test resuelve o rechaza cuando quiera */
    function pendingService() {
      const calls: { resolve(v: unknown[]): void; reject(e: unknown): void }[] = [];
      const search = vi.fn(
        () =>
          new Promise<unknown[]>((resolve, reject) => {
            calls.push({ resolve, reject });
          }),
      );
      const service = new YTMusicService({ createClient: () => ({ search }) as unknown as YoutubeClient });
      return { service, calls };
    }

    function lateVideo() {
      return {
        id: 'aaaaaaaaaaa',
        title: 'Tardía',
        author: { name: 'Artista' },
        lengthSeconds: 100,
        thumbnails: [],
        isLive: false,
      };
    }

    it('responde vacío a los 2 segundos y, si luego llega el resultado, no vuelve a responder', async () => {
      const { service, calls } = pendingService();
      useSuggestions(service);
      const { interaction, respond } = autocompletion('cancion');

      const answer = playCommand.autocomplete!(interaction);
      await vi.advanceTimersByTimeAsync(2000);
      await answer;
      calls[0].resolve([lateVideo()]);
      await flush();

      expect(respond).toHaveBeenCalledExactlyOnceWith([]);
    });

    it('si luego llega un fallo, tampoco vuelve a responder ni deja un rechazo sin capturar', async () => {
      const { service, calls } = pendingService();
      useSuggestions(service);
      const { interaction, respond } = autocompletion('cancion');

      const answer = playCommand.autocomplete!(interaction);
      await vi.advanceTimersByTimeAsync(2000);
      await answer;
      calls[0].reject(new Error('tarde'));
      await flush();

      expect(respond).toHaveBeenCalledExactlyOnceWith([]);
    });
  });
});

describe('control de acceso', () => {
  it('con el bot en su canal, /play desde otro canal se rechaza en efímero y no toca la cola', async () => {
    const { play, queueManager, replies, voiceManager } = setup();
    await play('primera');
    const before = titles(queueManager);
    voiceManager.connect.mockClear();

    await play('segunda', { channelId: 'voz-2' });

    expect(replies.at(-1)?.flags).toBe(MessageFlags.Ephemeral);
    expect(replies.at(-1)?.content).toContain('otro canal de voz');
    expect(titles(queueManager)).toEqual(before);
    expect(voiceManager.connect).not.toHaveBeenCalled();
  });

  it('mientras conecta a A, /play desde B no lo redirige', async () => {
    const { play, queueManager, voiceManager, replies } = setup();
    const connected = deferred();
    voiceManager.connect.mockImplementationOnce(async (_guild: unknown, channelId: string) => {
      // Lo que hace la conexión real: el canal de destino fijado y "conectando" hasta que esté lista
      const state = queueManager.getState('guild-1');
      state.updateVoiceState({ connected: false, channelId });
      state.setConnecting(true);
      await connected.promise;
      state.setConnecting(false);
      state.updateVoiceState({ connected: true, channelId });
      return {} as unknown as AudioPlayer;
    });

    const first = play('primera', { channelId: 'voz-1' });
    await flush();
    await play('segunda', { channelId: 'voz-2' });

    expect(replies.at(-1)?.content).toContain('otro canal de voz');
    expect(queueManager.getState('guild-1').voiceState.channelId).toBe('voz-1');
    connected.resolve();
    await first;
  });

  it('tras un fallo de conexión, /play desde otro canal lo trae y conserva la cola', async () => {
    const { play, queueManager, voiceManager } = setup();
    voiceManager.connect.mockRejectedValueOnce(new Error('No se pudo conectar al canal de voz'));

    await play('primera', { channelId: 'voz-1' });
    expect(queueManager.getState('guild-1').voiceState.connected).toBe(false);

    await play('segunda', { channelId: 'voz-2' });

    expect(voiceManager.connect).toHaveBeenLastCalledWith({ id: 'guild-1' }, 'voz-2');
    // Las dos peticiones siguen en la cola: la del fallo y la nueva
    expect(titles(queueManager)).toEqual(['Canción 1', 'Canción 1']);
    expect(queueManager.getState('guild-1').voiceState.channelId).toBe('voz-2');
    expect(queueManager.getQueue('guild-1').current).not.toBeNull();
  });
});

describe('texto que queda vacío al limpiarlo', () => {
  it('/play @@@ se rechaza en efímero sin buscar, sin conectar ni responder en público', async () => {
    const { play, steps, replies, musicService, voiceManager } = setup();

    await play('@@@');

    expect(steps).toEqual([]);
    expect(musicService.search).not.toHaveBeenCalled();
    expect(voiceManager.connect).not.toHaveBeenCalled();
    expect(replies).toHaveLength(1);
    expect(replies[0].flags).toBe(MessageFlags.Ephemeral);
    expect(replies[0].content).toContain('no tiene');
  });

  it('el autocompletado de @@ responde vacío sin llamar a YouTube', async () => {
    const suggest = vi.fn(async () => songs(3));
    const playCommand = createPlayCommand({
      musicService: { suggest } as unknown as IMusicService,
      queueManager: undefined!,
      musicPlayer: undefined!,
    });
    const respond = vi.fn<(choices: unknown) => Promise<void>>(async () => {});
    const interaction = {
      options: { getFocused: () => ({ name: 'query', value: '@@' }) },
      user: { id: 'user-1' },
      respond,
    } as unknown as AutocompleteInteraction;

    await playCommand.autocomplete!(interaction);

    expect(respond).toHaveBeenCalledExactlyOnceWith([]);
    expect(suggest).not.toHaveBeenCalled();
  });
});

describe('límites de la entrada', () => {
  it('una URL de más de 200 caracteres llega a resolveUrl sin cambios', async () => {
    const { play, musicService } = setup();
    const longUrl = `https://www.youtube.com/playlist?list=${'A'.repeat(220)}`;

    await play(`  ${longUrl}  `);

    expect(musicService.resolveUrl).toHaveBeenCalledWith(longUrl, 'user-1');
  });

  it('un texto de 201 caracteres se rechaza en efímero sin buscar ni conectar', async () => {
    const { play, steps, replies, musicService, voiceManager } = setup();

    await play('a'.repeat(201));

    expect(steps).toEqual([]);
    expect(musicService.search).not.toHaveBeenCalled();
    expect(voiceManager.connect).not.toHaveBeenCalled();
    expect(replies).toHaveLength(1);
    expect(replies[0].flags).toBe(MessageFlags.Ephemeral);
    expect(replies[0].content).toContain('demasiado larga');
  });

  it('una URL de más de 200 caracteres no llama a suggest en el autocompletado', async () => {
    const suggest = vi.fn(async () => songs(3));
    const playCommand = createPlayCommand({
      musicService: { suggest } as unknown as IMusicService,
      queueManager: undefined!,
      musicPlayer: undefined!,
    });
    const respond = vi.fn<(choices: unknown) => Promise<void>>(async () => {});
    const interaction = {
      options: { getFocused: () => ({ name: 'query', value: `https://youtu.be/${'a'.repeat(250)}` }) },
      user: { id: 'user-1' },
      respond,
    } as unknown as AutocompleteInteraction;

    await playCommand.autocomplete!(interaction);

    expect(respond).toHaveBeenCalledExactlyOnceWith([]);
    expect(suggest).not.toHaveBeenCalled();
  });
});

describe('/play con el canal lleno', () => {
  const FULL = '❌ Tu canal de voz está lleno. Haz sitio o suban el límite de personas y vuelve a intentarlo.';

  it('responde al momento en efímero con el motivo, sin conectar ni tocar la cola', async () => {
    const { play, steps, replies, queueManager } = setup();

    await play('cancion', { full: true });

    expect(replies).toEqual([{ content: FULL, flags: MessageFlags.Ephemeral }]);
    expect(steps).toEqual([]);
    expect(queueManager.getState('guild-1').voiceState.channelId).toBeUndefined();
  });

  it('con el bot ya dentro sigue añadiendo canciones', async () => {
    const { play, queueManager, voiceManager } = setup();
    await play('primera');

    await play('segunda', { full: true, botInside: true });
    // Conectado allí basta, aunque la caché de miembros no lo muestre
    await play('tercera', { full: true });

    expect(queueManager.getQueue('guild-1').length).toBe(2);
    expect(voiceManager.connect).toHaveBeenCalledOnce();
  });

  it('un canal anterior de una conexión fallida no cuenta como estar dentro', async () => {
    const { play, steps, replies, queueManager } = setup();
    queueManager.getState('guild-1').updateVoiceState({ connected: false, channelId: 'voz-1' });

    await play('cancion', { full: true });

    expect(replies.at(-1)?.content).toBe(FULL);
    expect(steps).toEqual([]);
  });

  it('con «Mover miembros» entra aunque esté lleno', async () => {
    const { play, voiceManager } = setup();

    await play('cancion', { full: true, canMove: true });

    expect(voiceManager.connect).toHaveBeenCalledOnce();
  });

  it('si no puede entrar por otra causa, no dice que esté lleno', async () => {
    const { play, steps, replies } = setup();

    await play('cancion', { joinable: false });

    expect(replies[0].content).toContain('No puedo entrar');
    expect(replies[0].content).not.toContain('lleno');
    expect(replies[0].flags).toBe(MessageFlags.Ephemeral);
    expect(steps).toEqual([]);
  });
});
