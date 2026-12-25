// ===== PRUEBAS: CADA COMANDO APLICA EL CONTROL DE ACCESO (SIN DISCORD NI RED) =====
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';
import { playCommand, injectPlayDeps } from '@/commands/music/play.js';
import { skipCommand, injectSkipDeps } from '@/commands/music/skip.js';
import { stopCommand, injectStopDeps } from '@/commands/music/stop.js';
import { pauseCommand, injectPauseDeps } from '@/commands/music/pause.js';
import { resumeCommand, injectResumeDeps } from '@/commands/music/resume.js';
import { clearCommand, injectClearDeps } from '@/commands/music/clear.js';
import { volumeCommand, injectVolumeDeps } from '@/commands/music/volume.js';
import { loopCommand, injectLoopDeps } from '@/commands/music/loop.js';
import { queueCommand, injectQueueDeps } from '@/commands/music/queue.js';
import { nowPlayingCommand, injectNowPlayingDeps } from '@/commands/music/nowplaying.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import type { IMusicService } from '@/services/YTMusicService.js';
import type { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { createTrack } from '@/structures/Track.js';
import type { CommandModule } from '@/types/command.js';

const BOT_CHANNEL = 'voz-A';
const OTHER_CHANNEL = 'voz-B';

function song(n: number) {
  return createTrack({
    title: `Canción ${n}`, author: 'Artista', duration: 100, source: 'youtube_music',
    url: `https://music.youtube.com/watch?v=${n}`, requestedBy: 'user-1', requestedAt: 0,
  });
}

function setup() {
  const queueManager = new QueueManager({ onIdleDisconnect: async () => {} });
  const musicPlayer = new MusicPlayer({
    queueManager,
    voiceManager: {
      getPlayer: () => undefined,
      connect: vi.fn(async () => { throw new Error('sin voz'); }),
      disconnect: vi.fn(async () => {}),
    } as unknown as VoiceConnectionManager,
    musicService: {
      search: vi.fn(async () => [song(9)]),
      resolveUrl: vi.fn(async () => [song(9)]),
      suggest: vi.fn(async () => []),
      openAudio: vi.fn(() => new Promise(() => {})),
    } as unknown as IMusicService,
    getChannel: async () => null,
  });

  // Reproduciendo "Canción 1" con dos pendientes, en el canal del bot
  queueManager.getQueue('guild-1').add([song(1), song(2), song(3)]);
  queueManager.getState('guild-1').updateVoiceState({ connected: true, channelId: BOT_CHANNEL });

  injectPlayDeps({ musicService: {} as IMusicService, queueManager, musicPlayer });
  injectSkipDeps({ queueManager, musicPlayer });
  injectStopDeps({ queueManager, musicPlayer });
  injectPauseDeps({ queueManager, musicPlayer });
  injectResumeDeps({ queueManager, musicPlayer });
  injectClearDeps({ queueManager, musicPlayer });
  injectVolumeDeps({ queueManager, musicPlayer });
  injectLoopDeps({ queueManager, musicPlayer });
  injectQueueDeps({ queueManager });
  injectNowPlayingDeps({ queueManager, musicPlayer });

  // Todo lo que podría cambiar la reproducción o la cola
  const spies = {
    add: vi.spyOn(musicPlayer, 'add'),
    play: vi.spyOn(musicPlayer, 'play'),
    skip: vi.spyOn(musicPlayer, 'skip'),
    close: vi.spyOn(musicPlayer, 'close'),
    pause: vi.spyOn(musicPlayer, 'pause'),
    resume: vi.spyOn(musicPlayer, 'resume'),
    clear: vi.spyOn(musicPlayer, 'clear'),
    setVolume: vi.spyOn(musicPlayer, 'setVolume'),
    setLoopMode: vi.spyOn(musicPlayer, 'setLoopMode'),
  };

  const snapshot = () => {
    const state = queueManager.getState('guild-1');
    const queue = state.queue;
    return {
      current: queue.current?.title,
      upcoming: queue.upcoming.map((t) => t.title),
      volume: queue.volume,
      loopMode: queue.loopMode,
      playback: state.playbackState,
      channelId: state.voiceState.channelId,
      connected: state.voiceState.connected,
    };
  };

  /** Ejecuta un comando como si lo pidiera alguien en `channelId` (o fuera de voz si es null) */
  const run = async (command: CommandModule, channelId: string | null, options: Partial<{
    integer: number | null; string: string | null; boolean: boolean | null;
  }> = {}) => {
    const replies: Reply[] = [];
    await command.execute({
      guildId: 'guild-1',
      user: { id: 'user-2' },
      channelId: 'texto-1',
      client: { user: { id: 'bot' } },
      guild: { id: 'guild-1', members: { cache: new Map() } },
      member: { voice: { channel: channelId ? { id: channelId, permissionsFor: () => ({ has: () => true }) } : null } },
      options: {
        getInteger: () => options.integer ?? null,
        getString: (name: string) => (name === 'query' ? options.string ?? 'cancion' : options.string ?? null),
        getBoolean: () => options.boolean ?? null,
      },
      reply: async (value: Reply) => { replies.push(value); },
      deferReply: async () => {},
      editReply: async (value: Reply) => { replies.push(value); },
    } as unknown as ChatInputCommandInteraction);
    return replies;
  };

  return { queueManager, musicPlayer, spies, snapshot, run };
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

/** Lo que el comando responde: texto, flags y embeds */
type Reply = { content?: string; flags?: number; embeds?: { toJSON(): { title?: string } }[] };

/** Los comandos que actúan rechazan a quien está en otro canal sin cambiar nada */
const ACTING: { name: string; command: CommandModule; options?: Parameters<ReturnType<typeof setup>['run']>[2]; spy: string }[] = [
  { name: '/skip', command: skipCommand, spy: 'skip' },
  { name: '/stop', command: stopCommand, spy: 'close' },
  { name: '/pause', command: pauseCommand, spy: 'pause' },
  { name: '/resume', command: resumeCommand, spy: 'resume' },
  { name: '/clear', command: clearCommand, spy: 'clear' },
  { name: '/volume nivel', command: volumeCommand, options: { integer: 50 }, spy: 'setVolume' },
  { name: '/loop modo', command: loopCommand, options: { string: 'track' }, spy: 'setLoopMode' },
  { name: '/play', command: playCommand, options: { string: 'cancion' }, spy: 'add' },
];

describe('los ocho comandos que actúan', () => {
  it.each(ACTING)('$name desde otro canal se rechaza en efímero y no cambia nada', async ({ command, options, spy }) => {
    const { spies, snapshot, run } = setup();
    const before = snapshot();

    const [reply] = await run(command, OTHER_CHANNEL, options);

    expect(reply.flags).toBe(MessageFlags.Ephemeral);
    expect(reply.content).toContain('otro canal de voz');
    expect(snapshot()).toEqual(before);
    expect(spies[spy as keyof typeof spies]).not.toHaveBeenCalled();
  });

  it.each(ACTING)('$name fuera de cualquier canal se rechaza', async ({ command, options }) => {
    const { snapshot, run } = setup();
    const before = snapshot();

    const [reply] = await run(command, null, options);

    expect(reply.flags).toBe(MessageFlags.Ephemeral);
    expect(reply.content).toContain('canal de voz');
    expect(snapshot()).toEqual(before);
  });

  it.each(ACTING.filter((c) => c.name !== '/play'))('$name desde el mismo canal sí actúa', async ({ command, options, spy }) => {
    const { spies, run } = setup();

    const replies = await run(command, BOT_CHANNEL, options);

    // Puede responder con un error propio del comando, pero nunca con el de acceso
    expect(replies[0].content ?? '').not.toMatch(/canal de voz/);
    expect(spies[spy as keyof typeof spies]).toHaveBeenCalled();
  });
});

describe('lectura abierta a todos', () => {
  it.each([
    ['/volume sin nivel', volumeCommand, undefined, 'Volumen actual'],
    ['/loop sin modo', loopCommand, undefined, 'Modo de bucle actual'],
    ['/queue', queueCommand, undefined, 'Cola de reproducción'],
    ['/nowplaying', nowPlayingCommand, undefined, 'Reproduciendo ahora'],
  ] as const)('%s responde desde otro canal y desde fuera de voz', async (_name, command, options, title) => {
    const { run, spies } = setup();

    for (const channel of [OTHER_CHANNEL, null]) {
      const [reply] = await run(command, channel, options as Parameters<typeof run>[2]);
      expect(reply.flags).toBeUndefined();
      expect(reply.embeds?.[0].toJSON().title).toContain(title);
    }
    expect(spies.setVolume).not.toHaveBeenCalled();
    expect(spies.setLoopMode).not.toHaveBeenCalled();
  });
});

describe('bot desconectado', () => {
  it('/skip fuera de su canal dice que use /play, sin tocar la cola', async () => {
    const { queueManager, run, snapshot } = setup();
    queueManager.getState('guild-1').updateVoiceState({ connected: false, channelId: undefined });
    const before = snapshot();

    const [reply] = await run(skipCommand, OTHER_CHANNEL);

    expect(reply.content).toContain('/play');
    expect(reply.flags).toBe(MessageFlags.Ephemeral);
    expect(snapshot()).toEqual(before);
  });

  it('/resume desde otro canal continúa la cola tras un fallo de conexión (trae al bot)', async () => {
    const { queueManager, spies, run } = setup();
    // Conexión fallida: el canal anterior quedó, pero el bot no está conectado
    queueManager.getState('guild-1').updateVoiceState({ connected: false, channelId: BOT_CHANNEL });

    const replies = await run(resumeCommand, OTHER_CHANNEL);

    // Sin sesión de reproducción el propio /resume no puede continuar aquí; el acceso sí se concede
    expect(replies[0].content ?? '').not.toMatch(/canal de voz/);
    expect(queueManager.getState('guild-1').voiceState.channelId).toBe(OTHER_CHANNEL);
    expect(spies.resume).toHaveBeenCalledOnce();
  });

  it('/resume con la cola vacía no trae al bot a ningún canal', async () => {
    const { queueManager, run } = setup();
    queueManager.getState('guild-1').updateVoiceState({ connected: false, channelId: undefined });
    queueManager.getQueue('guild-1').reset();

    const [reply] = await run(resumeCommand, OTHER_CHANNEL);

    // Sin nada en cola no hay nada que continuar, así que no se trae al bot
    expect(reply.content).toContain('/play');
    expect(queueManager.getState('guild-1').voiceState.channelId).toBeUndefined();
  });
});
