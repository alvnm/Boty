// ===== PRUEBAS: /play DE PRINCIPIO A FIN (SIN DISCORD NI RED) =====
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AudioResource } from '@discordjs/voice';
import { playCommand, injectPlayDeps } from '@/commands/music/play.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { MusicError, type AudioFormatKind, type IMusicService } from '@/services/YTMusicService.js';
import { createTrack } from '@/structures/Track.js';
import type { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';

function songs(count: number) {
  return Array.from({ length: count }, (_, i) =>
    createTrack({
      title: `Canción ${i + 1}`, author: 'Artista', duration: 100, source: 'youtube_music',
      url: `https://music.youtube.com/watch?v=aaaaaaaaaa${i}`, requestedBy: 'user-1', requestedAt: 0,
    }),
  );
}

function setup({ format = 'webm-opus' as AudioFormatKind } = {}) {
  const steps: string[] = [];
  const resources: AudioResource[] = [];
  const replies: any[] = [];
  const messages: any[] = [];

  const musicService = {
    initialize: vi.fn(async () => {}),
    search: vi.fn(async () => { steps.push('buscar'); return songs(3); }),
    resolveTrack: vi.fn(async () => { steps.push('resolver'); return songs(1)[0]; }),
    openAudio: vi.fn(async () => { steps.push('abrir'); return { stream: new PassThrough(), format }; }),
  } satisfies IMusicService;

  const queueManager = new QueueManager({ onIdleDisconnect: async () => {} });

  const player = Object.assign(new EventEmitter(), {
    state: { status: 'idle' },
    play: (resource: AudioResource) => { steps.push('reproducir'); resources.push(resource); },
  });
  let connected = false;
  const voiceManager = {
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
    getChannel: async () => ({
      isTextBased: () => true,
      send: async (message: unknown) => { messages.push(message); },
    }) as any,
  });

  injectPlayDeps({ musicService, queueManager, musicPlayer });

  const play = async (query: string) => {
    await playCommand.execute({
      options: { getString: () => query, getBoolean: () => null },
      member: { voice: { channel: { id: 'voz-1', permissionsFor: () => ({ has: () => true }) } } },
      client: { user: { id: 'bot' } },
      user: { id: 'user-1' },
      guildId: 'guild-1',
      guild: { id: 'guild-1' },
      channelId: 'texto-1',
      deferReply: async () => {},
      reply: async (reply: unknown) => { replies.push(reply); },
      editReply: async (reply: unknown) => { replies.push(reply); },
    } as any);
  };

  return { play, steps, resources, replies, messages, musicService, voiceManager, queueManager, player };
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

    expect(steps).toEqual(['buscar', 'conectar', 'abrir', 'reproducir']);
    expect(voiceManager.connect).toHaveBeenCalledWith({ id: 'guild-1' }, 'voz-1');
    expect(resources).toHaveLength(1);
    const queue = queueManager.getQueue('guild-1');
    expect(queue.length).toBe(0);
    expect(queue.current?.title).toBe('Canción 1');
  });

  it('con una URL añade ese video', async () => {
    const { play, steps } = setup();

    await play('https://music.youtube.com/watch?v=aaaaaaaaaa0');

    expect(steps).toEqual(['resolver', 'conectar', 'abrir', 'reproducir']);
  });

  it('rechaza las URL que no son de YouTube', async () => {
    const { play, steps, replies } = setup();

    await play('https://open.spotify.com/track/abc');

    expect(steps).toEqual([]);
    expect(replies.at(-1).content).toContain('YouTube');
  });

  // Con volumen, @discordjs/voice decodifica también WebM/Opus con FFmpeg
  it.each(['webm-opus', 'other'] as const)('prepara %s con control de volumen', async (format) => {
    const { play, resources } = setup({ format });

    await play('cancion');

    expect(resources[0].edges.map((edge) => edge.type)).toEqual(['ffmpeg pcm', 'volume transformer', 'opus encoder']);
    expect(resources[0].volume?.volume).toBe(0.5);
  });
});

describe('fallos', () => {
  it('avisa en el canal de texto con el motivo si no se puede abrir el audio', async () => {
    const { play, musicService, messages } = setup();
    musicService.openAudio.mockRejectedValueOnce(new MusicError('edad'));

    await play('cancion');

    expect(messages.at(-1).content).toContain('Canción 1');
    expect(messages.at(-1).content).toContain('restricción de edad');
  });

  it('muestra un mensaje claro si la búsqueda falla', async () => {
    const { play, musicService, replies, voiceManager } = setup();
    musicService.search.mockRejectedValueOnce(new MusicError('bloqueo'));

    await play('cancion');

    expect(replies.at(-1).content).toContain('YouTube está limitando');
    expect(voiceManager.connect).not.toHaveBeenCalled();
  });

  it('si el audio se corta dos veces mientras suena, reintenta y después avisa', async () => {
    const { play, player, messages, steps } = setup();
    await play('cancion');

    player.emit('error', new Error('aborted'));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(steps.filter((step) => step === 'reproducir')).toHaveLength(2);

    player.emit('error', new Error('aborted'));
    await vi.advanceTimersByTimeAsync(0);

    expect(messages.at(-1).content).toContain('fallo temporal');
  });
});
