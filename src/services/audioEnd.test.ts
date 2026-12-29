// ===== PRUEBAS: CUÁNDO SE DA UNA CANCIÓN POR TERMINADA (SIN DISCORD NI RED) =====
// Gestor de voz y reproductor de audio reales; la conexión es falsa y el audio, un WebM mínimo.
import { EventEmitter } from 'node:events';
import { PassThrough, type Readable } from 'node:stream';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  joinVoiceChannel,
  type AudioPlayer,
  type CreateAudioResourceOptions,
  type VoiceConnection,
} from '@discordjs/voice';
import type { Guild, TextChannel } from 'discord.js';
import { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import type { IMusicService } from '@/services/YTMusicService.js';
import { createTrack } from '@/structures/Track.js';
import type { LoopMode } from '@/types';

vi.mock('@discordjs/voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@discordjs/voice')>();
  return {
    ...actual,
    joinVoiceChannel: vi.fn(),
    // El control de volumen mete FFmpeg, un proceso aparte que el reloj falso no puede gobernar
    createAudioResource: (input: Readable, options: CreateAudioResourceOptions<unknown>) =>
      actual.createAudioResource(input, { ...options, inlineVolume: false }),
  };
});

const GUILD = { id: 'guild-1', voiceAdapterCreator: () => ({}) } as unknown as Guild;

/** Un elemento EBML; sin `data`, un contenedor de tamaño desconocido */
const element = (id: string, data?: Buffer) =>
  Buffer.concat([
    Buffer.from(id, 'hex'),
    data ? Buffer.from([0x80 | data.length]) : Buffer.from('01ffffffffffffff', 'hex'),
    data ?? Buffer.alloc(0),
  ]);
/** Cabecera de un WebM con una sola pista de audio Opus */
const HEADER = Buffer.concat([
  element('1a45dfa3', Buffer.alloc(0)),
  element('18538067'),
  element('1654ae6b'),
  element('ae'),
  element('d7', Buffer.from([1])),
  element('83', Buffer.from([2])),
  element('63a2', Buffer.concat([Buffer.from('OpusHead'), Buffer.from('010200000080bb0000000000', 'hex')])),
  element('1f43b675'),
]);
/** `ms` de audio, en bloques de 20 ms */
const audio = (ms: number) =>
  Buffer.concat(Array.from({ length: ms / 20 }, () => element('a3', Buffer.from('81000080f8fffe', 'hex'))));

/** Conexión siempre lista que acepta y descarta los paquetes */
function fakeConnection() {
  const connection = Object.assign(new EventEmitter(), {
    state: { status: 'signalling' },
    subscribe: (player: AudioPlayer) => (player as unknown as { subscribe(c: unknown): unknown }).subscribe(connection),
    prepareAudioPacket: () => {},
    dispatchAudio: () => true,
    setSpeaking: () => {},
    destroy: () => {
      connection.state = { status: 'destroyed' };
    },
  });
  queueMicrotask(() => {
    connection.state = { status: 'ready' };
    connection.emit('stateChange', { status: 'signalling' }, connection.state);
    connection.emit('ready');
  });
  return connection;
}

let cleanup = async () => {};

/** `source` escribe en el audio recién abierto de cada canción */
function setup(source: (title: string, stream: PassThrough) => void, { loop = 'off' as LoopMode } = {}) {
  vi.mocked(joinVoiceChannel).mockImplementation(() => fakeConnection() as unknown as VoiceConnection);
  const messages: { content?: string }[] = [];
  const opened: { title: string; stream: PassThrough }[] = [];
  const openAudio = vi.fn(async ({ title }: { title: string }) => {
    const stream = new PassThrough();
    opened.push({ title, stream });
    source(title, stream);
    return { stream, format: 'webm-opus' as const };
  });

  const queueManager = new QueueManager();
  const voiceManager = new VoiceConnectionManager(queueManager);
  const musicPlayer = new MusicPlayer({
    queueManager,
    voiceManager,
    musicService: { openAudio } as unknown as IMusicService,
    hasListeners: () => true,
    getChannel: async () =>
      ({
        isTextBased: () => true,
        send: async (message: { content?: string }) => {
          messages.push(message);
        },
      }) as unknown as TextChannel,
  });
  cleanup = () => musicPlayer.close(GUILD.id, 'stop');

  const queue = () => queueManager.getQueue(GUILD.id);
  const start = async (...titles: string[]) => {
    queueManager.getState(GUILD.id).setTextChannelId('texto-1');
    queueManager.getState(GUILD.id).updateVoiceState({ channelId: 'voz-1' });
    queue().setLoopMode(loop);
    await musicPlayer.add(GUILD, async () =>
      titles.map((title) =>
        createTrack({
          title,
          author: 'Artista',
          duration: 100,
          source: 'youtube_music',
          url: `https://music.youtube.com/watch?v=${title}`,
          requestedBy: 'user-1',
          requestedAt: 0,
        }),
      ),
    );
    await musicPlayer.play(GUILD);
  };
  const current = () => queue().current?.title;
  const progress = () => musicPlayer.getNowPlaying(GUILD.id)?.progress;
  const openedTitles = () => opened.map((o) => o.title);
  const stream = () => opened.at(-1)!.stream;
  const warnings = () => messages.filter((m) => m.content?.includes('No se pudo reproducir'));

  return { start, current, progress, openedTitles, stream, messages, warnings };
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

afterEach(async () => {
  // Parar el reproductor deja quieto el reloj de audio de la librería para la siguiente prueba
  await cleanup();
  await wait(100);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** `a` se queda a medias; las demás duran un segundo */
const stalls = (title: string, stream: PassThrough) => {
  stream.write(Buffer.concat([HEADER, audio(1_000)]));
  if (title !== 'a') stream.end();
};

describe('parón de red', () => {
  it('de unos segundos no salta la canción: sigue donde estaba al volver los datos', async () => {
    const { start, stream, current, progress, openedTitles, warnings } = setup(stalls);
    await start('a', 'b');

    await wait(4_000);
    expect(current()).toBe('a');
    expect(progress()).toBe(1_000);

    stream().write(audio(1_000));
    await wait(500);

    expect(current()).toBe('a');
    expect(progress()).toBeGreaterThan(1_000);
    expect(openedTitles()).toEqual(['a']);
    expect(warnings()).toEqual([]);
  });

  it('más largo que el margen: un reintento y, si vuelve a fallar, aviso y siguiente', async () => {
    const { start, current, openedTitles, warnings } = setup(stalls);
    await start('a', 'b', 'c');

    await wait(8_500);
    expect(openedTitles()).toEqual(['a', 'a']);
    expect(warnings()).toEqual([]);

    await wait(6_500);
    expect(openedTitles().slice(0, 3)).toEqual(['a', 'a', 'b']);
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0].content).toContain('**a**');
    expect(current()).not.toBe('a');
  });
});

describe('audio que termina sin haber sonado', () => {
  /** `a` llega vacía; las demás duran un segundo */
  const empty = (title: string, stream: PassThrough) => {
    stream.end(title === 'a' ? HEADER : Buffer.concat([HEADER, audio(1_000)]));
  };

  it('cuenta como fallo: un reintento, aviso y siguiente', async () => {
    const { start, openedTitles, warnings } = setup(empty);
    await start('a', 'b');

    await wait(3_000);

    expect(openedTitles()).toEqual(['a', 'a', 'b']);
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0].content).toContain('**a**');
  });

  it('con bucle de canción no entra en un bucle sin fin ni llena el canal', async () => {
    const { start, current, openedTitles, messages } = setup(empty, { loop: 'track' });
    await start('a');

    await wait(60_000);

    expect(openedTitles()).toEqual(['a', 'a']);
    expect(current()).toBeUndefined();
    // Dos «Reproduciendo ahora» y el aviso del fallo
    expect(messages).toHaveLength(3);
  });
});

describe('final normal', () => {
  it('pasa a la siguiente sin una espera apreciable', async () => {
    const { start, current, warnings } = setup((_, stream) => {
      stream.end(Buffer.concat([HEADER, audio(1_000)]));
    });
    await start('a', 'b');

    await wait(900);
    expect(current()).toBe('a');
    await wait(400);

    expect(current()).toBe('b');
    expect(warnings()).toEqual([]);
  });

  it('una canción muy corta no cuenta como fallo', async () => {
    const { start, openedTitles, warnings } = setup((_, stream) => {
      stream.end(Buffer.concat([HEADER, audio(20)]));
    });
    await start('a', 'b');

    await wait(3_000);

    expect(openedTitles()).toEqual(['a', 'b']);
    expect(warnings()).toEqual([]);
  });
});
