// ===== PRUEBAS: CADA COMANDO APLICA EL CONTROL DE ACCESO (SIN DISCORD NI RED) =====
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MessageFlags, type ChatInputCommandInteraction, type Guild } from 'discord.js';
import { createMusicCommands } from '@/commands/music/index.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import type { IMusicService } from '@/services/YTMusicService.js';
import type { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { createTrack } from '@/structures/Track.js';

const BOT_CHANNEL = 'voz-A';
const OTHER_CHANNEL = 'voz-B';

function song(n: number) {
  return createTrack({
    title: `Canción ${n}`,
    author: 'Artista',
    duration: 100,
    source: 'youtube_music',
    url: `https://music.youtube.com/watch?v=${n}`,
    requestedBy: 'user-1',
    requestedAt: 0,
  });
}

function setup() {
  const queueManager = new QueueManager();
  const voiceManager = {
    getPlayer: () => undefined,
    connect: vi.fn(async () => {
      throw new Error('sin voz');
    }),
    disconnect: vi.fn(async () => {}),
  };
  const musicService = {
    search: vi.fn(async () => [song(9)]),
    resolveUrl: vi.fn(async () => [song(9)]),
    suggest: vi.fn(async () => []),
    openAudio: vi.fn((): Promise<never> => new Promise(() => {})),
  };
  const musicPlayer = new MusicPlayer({
    queueManager,
    voiceManager: voiceManager as unknown as VoiceConnectionManager,
    musicService: musicService as unknown as IMusicService,
    hasListeners: () => true,
    getChannel: async () => null,
  });

  // Reproduciendo "Canción 1" con dos pendientes, en el canal del bot
  queueManager.getQueue('guild-1').add([song(1), song(2), song(3)]);
  queueManager.getState('guild-1').updateVoiceState({ connected: true, channelId: BOT_CHANNEL });

  const commands = createMusicCommands({ musicService: {} as IMusicService, queueManager, musicPlayer });

  // Todo lo que podría cambiar la reproducción o la cola
  const spies = {
    add: vi.spyOn(musicPlayer, 'add'),
    play: vi.spyOn(musicPlayer, 'play'),
    skip: vi.spyOn(musicPlayer, 'skip'),
    close: vi.spyOn(musicPlayer, 'close'),
    pause: vi.spyOn(musicPlayer, 'pause'),
    resume: vi.spyOn(musicPlayer, 'resume'),
    clear: vi.spyOn(musicPlayer, 'clear'),
    remove: vi.spyOn(musicPlayer, 'remove'),
    shuffle: vi.spyOn(musicPlayer, 'shuffle'),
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
  const run = async (
    name: string,
    channelId: string | null,
    options: Partial<{
      integer: number | null;
      string: string | null;
      boolean: boolean | null;
    }> = {},
    channel: Partial<{ full: boolean; joinable: boolean; members: Map<string, unknown> }> = {},
  ) => {
    const command = commands.find((c) => c.data.name === name)!;
    const replies: Reply[] = [];
    await command.execute({
      guildId: 'guild-1',
      user: { id: 'user-2' },
      channelId: 'texto-1',
      client: { user: { id: 'bot' } },
      guild: { id: 'guild-1', members: { cache: new Map() } },
      member: {
        voice: {
          channel: channelId
            ? {
                id: channelId,
                joinable: true,
                members: new Map(),
                permissionsFor: () => ({ has: (flag: unknown) => flag !== 'MoveMembers' }),
                ...channel,
              }
            : null,
        },
      },
      options: {
        getInteger: () => options.integer ?? null,
        getString: (name: string) => (name === 'query' ? (options.string ?? 'cancion') : (options.string ?? null)),
        getBoolean: () => options.boolean ?? null,
      },
      reply: async (value: Reply) => {
        replies.push(value);
      },
      deferReply: async () => {},
      editReply: async (value: Reply) => {
        replies.push(value);
      },
    } as unknown as ChatInputCommandInteraction);
    return replies;
  };

  return { queueManager, musicPlayer, musicService, voiceManager, spies, snapshot, run };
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
const ACTING: {
  name: string;
  command: string;
  options?: Parameters<ReturnType<typeof setup>['run']>[2];
  spy: string;
}[] = [
  { name: '/skip', command: 'skip', spy: 'skip' },
  { name: '/stop', command: 'stop', spy: 'close' },
  { name: '/pause', command: 'pause', spy: 'pause' },
  { name: '/resume', command: 'resume', spy: 'resume' },
  { name: '/clear', command: 'clear', spy: 'clear' },
  { name: '/remove', command: 'remove', options: { integer: 1 }, spy: 'remove' },
  { name: '/shuffle', command: 'shuffle', spy: 'shuffle' },
  { name: '/volume nivel', command: 'volume', options: { integer: 50 }, spy: 'setVolume' },
  { name: '/loop modo', command: 'loop', options: { string: 'track' }, spy: 'setLoopMode' },
  { name: '/play', command: 'play', options: { string: 'cancion' }, spy: 'add' },
];

describe('los diez comandos que actúan', () => {
  it.each(ACTING)(
    '$name desde otro canal se rechaza en efímero y no cambia nada',
    async ({ command, options, spy }) => {
      const { spies, snapshot, run } = setup();
      const before = snapshot();

      const [reply] = await run(command, OTHER_CHANNEL, options);

      expect(reply.flags).toBe(MessageFlags.Ephemeral);
      expect(reply.content).toContain('otro canal de voz');
      expect(snapshot()).toEqual(before);
      expect(spies[spy as keyof typeof spies]).not.toHaveBeenCalled();
    },
  );

  it.each(ACTING)('$name fuera de cualquier canal se rechaza', async ({ command, options }) => {
    const { snapshot, run } = setup();
    const before = snapshot();

    const [reply] = await run(command, null, options);

    expect(reply.flags).toBe(MessageFlags.Ephemeral);
    expect(reply.content).toContain('canal de voz');
    expect(snapshot()).toEqual(before);
  });

  it.each(ACTING.filter((c) => c.name !== '/play'))(
    '$name desde el mismo canal sí actúa',
    async ({ command, options, spy }) => {
      const { spies, run } = setup();

      const replies = await run(command, BOT_CHANNEL, options);

      // Puede responder con un error propio del comando, pero nunca con el de acceso
      expect(replies[0].content ?? '').not.toMatch(/canal de voz/);
      expect(spies[spy as keyof typeof spies]).toHaveBeenCalled();
    },
  );
});

describe('lectura abierta a todos', () => {
  it.each([
    ['/volume sin nivel', 'volume', undefined, 'Volumen actual'],
    ['/loop sin modo', 'loop', undefined, 'Modo de bucle actual'],
    ['/queue', 'queue', undefined, 'Cola de reproducción'],
    ['/nowplaying', 'nowplaying', undefined, 'Reproduciendo ahora'],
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

    const [reply] = await run('skip', OTHER_CHANNEL);

    expect(reply.content).toContain('/play');
    expect(reply.flags).toBe(MessageFlags.Ephemeral);
    expect(snapshot()).toEqual(before);
  });

  it('/resume desde otro canal continúa la cola tras un fallo de conexión (trae al bot)', async () => {
    const { queueManager, spies, run } = setup();
    // Conexión fallida: el canal anterior quedó, pero el bot no está conectado
    queueManager.getState('guild-1').updateVoiceState({ connected: false, channelId: BOT_CHANNEL });

    const replies = await run('resume', OTHER_CHANNEL);

    // Sin sesión de reproducción el propio /resume no puede continuar aquí; el acceso sí se concede
    expect(replies[0].content ?? '').not.toMatch(/canal de voz/);
    expect(queueManager.getState('guild-1').voiceState.channelId).toBe(OTHER_CHANNEL);
    expect(spies.resume).toHaveBeenCalledOnce();
  });

  it('/resume con la cola vacía no trae al bot a ningún canal', async () => {
    const { queueManager, run } = setup();
    queueManager.getState('guild-1').updateVoiceState({ connected: false, channelId: undefined });
    queueManager.getQueue('guild-1').reset();

    const [reply] = await run('resume', OTHER_CHANNEL);

    // Sin nada en cola no hay nada que continuar, así que no se trae al bot
    expect(reply.content).toContain('/play');
    expect(queueManager.getState('guild-1').voiceState.channelId).toBeUndefined();
  });
});

describe('cola conservada tras un fallo de conexión', () => {
  /** La conexión falla de verdad: queda la cola, el canal anterior y ninguna conexión */
  async function failedConnection() {
    const context = setup();
    context.queueManager.getState('guild-1').updateVoiceState({ connected: false });
    context.musicService.openAudio.mockRejectedValueOnce(new Error('sin audio'));
    await context.musicPlayer.play({ id: 'guild-1' } as Guild);
    return context;
  }

  it('/stop vacía la cola y cierra la sesión sin traer al bot', async () => {
    const { queueManager, voiceManager, run } = await failedConnection();
    voiceManager.connect.mockClear();

    const [reply] = await run('stop', OTHER_CHANNEL);

    expect(reply.embeds?.[0].toJSON().title).toContain('detenida');
    expect(queueManager.hasState('guild-1')).toBe(false);
    expect(voiceManager.connect).not.toHaveBeenCalled();
  });

  it('/clear quita las pendientes y conserva la actual sin traer al bot', async () => {
    const { voiceManager, snapshot, run } = await failedConnection();
    voiceManager.connect.mockClear();
    const before = snapshot();

    const [reply] = await run('clear', OTHER_CHANNEL);

    expect(reply.embeds?.[0].toJSON().title).toContain('Cola limpiada');
    expect(snapshot()).toEqual({ ...before, upcoming: [] });
    expect(voiceManager.connect).not.toHaveBeenCalled();
  });

  it('/stop no deja temporizadores pendientes', async () => {
    vi.useFakeTimers();
    try {
      const { run } = await failedConnection();

      await run('stop', OTHER_CHANNEL);

      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['remove', ['Canción 3']],
    ['shuffle', ['Canción 2', 'Canción 3']],
  ])('/%s edita las pendientes sin traer al bot', async (command, upcoming) => {
    const { voiceManager, snapshot, run } = await failedConnection();
    voiceManager.connect.mockClear();
    const before = snapshot();

    await run(command, OTHER_CHANNEL, { integer: 1 });

    const after = snapshot();
    expect({ ...after, upcoming: [...after.upcoming].sort() }).toEqual({ ...before, upcoming });
    expect(voiceManager.connect).not.toHaveBeenCalled();
  });

  it.each(['stop', 'clear'])('/%s de alguien fuera de voz se rechaza y la cola sigue', async (command) => {
    const { snapshot, run } = await failedConnection();
    const before = snapshot();

    const [reply] = await run(command, null);

    expect(reply.flags).toBe(MessageFlags.Ephemeral);
    expect(reply.content).toContain('Debes estar en un canal de voz');
    expect(snapshot()).toEqual(before);
  });

  it('/skip sigue pidiendo /play y no toca la cola', async () => {
    const { snapshot, run } = await failedConnection();
    const before = snapshot();

    const [reply] = await run('skip', OTHER_CHANNEL);

    expect(reply.content).toContain('/play');
    expect(snapshot()).toEqual(before);
  });

  it.each(['stop', 'clear'])('/%s sin cola ni conexión responde como antes y no crea estado', async (command) => {
    const { queueManager, voiceManager, run } = setup();
    queueManager.deleteState('guild-1');

    const [reply] = await run(command, OTHER_CHANNEL);

    expect(reply.flags).toBe(MessageFlags.Ephemeral);
    expect(reply.content).toContain('No estoy en ningún canal de voz');
    expect(queueManager.hasState('guild-1')).toBe(false);
    expect(voiceManager.connect).not.toHaveBeenCalled();
  });
});

describe('/resume al traer al bot a un canal lleno', () => {
  const FULL = { full: true, joinable: false };

  it('lo rechaza en efímero con el motivo, sin conectar ni tocar la cola', async () => {
    const { queueManager, voiceManager, spies, snapshot, run } = setup();
    // Conexión fallida: queda el canal anterior, que no cuenta como estar dentro
    queueManager.getState('guild-1').updateVoiceState({ connected: false, channelId: BOT_CHANNEL });
    const before = snapshot();

    const [reply] = await run('resume', BOT_CHANNEL, {}, FULL);

    expect(reply.flags).toBe(MessageFlags.Ephemeral);
    expect(reply.content).toContain('lleno');
    expect(snapshot()).toEqual(before);
    expect(spies.resume).not.toHaveBeenCalled();
    expect(voiceManager.connect).not.toHaveBeenCalled();
  });

  it('con el bot ya dentro del canal lleno actúa como siempre', async () => {
    const { spies, run } = setup();

    await run('resume', BOT_CHANNEL, {}, FULL);

    expect(spies.resume).toHaveBeenCalledOnce();
  });
});

/** Título y descripción del primer embed de una respuesta */
const embedOf = (reply: Reply) => reply.embeds![0]!.toJSON() as { title?: string; description?: string };

describe('respuestas de /remove', () => {
  it('quita la de esa posición y dice cuál era', async () => {
    const { snapshot, run } = setup();

    const [reply] = await run('remove', BOT_CHANNEL, { integer: 2 });

    expect(reply.flags).toBeUndefined();
    expect(embedOf(reply).title).toContain('quitada');
    expect(embedOf(reply).description).toContain('Canción 3');
    expect(snapshot().upcoming).toEqual(['Canción 2']);
  });

  it('una posición inexistente da un error efímero sin alterar la cola', async () => {
    const { snapshot, run } = setup();
    const before = snapshot();

    const [reply] = await run('remove', BOT_CHANNEL, { integer: 3 });

    expect(reply.flags).toBe(MessageFlags.Ephemeral);
    expect(reply.content).toContain('Posición inválida. Hay 2 canción(es) pendientes');
    expect(snapshot()).toEqual(before);
  });

  it('recorta los títulos y autores largos como /queue', async () => {
    const { queueManager, run } = setup();
    queueManager.getQueue('guild-1').insertNext({ ...song(4), title: 't'.repeat(5000), author: 'u'.repeat(5000) });

    const [reply] = await run('remove', BOT_CHANNEL, { integer: 1 });

    expect(embedOf(reply).description).toContain(`${'t'.repeat(99)}…`);
    expect(embedOf(reply).description!.length).toBeLessThan(300);
  });
});

describe('respuestas de /shuffle', () => {
  it('dice cuántas ha mezclado y cuál suena después', async () => {
    const { queueManager, run } = setup();

    const [reply] = await run('shuffle', BOT_CHANNEL);

    expect(reply.flags).toBeUndefined();
    expect(embedOf(reply).title).toContain('mezclada');
    expect(embedOf(reply).description).toContain('**2** canciones');
    expect(embedOf(reply).description).toContain(queueManager.getQueue('guild-1').upcoming[0]!.title);
  });

  it.each([
    [0, 'No hay canciones pendientes'],
    [1, 'Solo hay una canción pendiente'],
  ])('con %i pendiente(s) lo explica en efímero', async (pending, message) => {
    const { queueManager, spies, run } = setup();
    const queue = queueManager.getQueue('guild-1');
    while (queue.length > pending) queue.removeAt(1);

    const [reply] = await run('shuffle', BOT_CHANNEL);

    expect(reply.flags).toBe(MessageFlags.Ephemeral);
    expect(reply.content).toContain(message);
    expect(spies.shuffle).not.toHaveBeenCalled();
  });
});
