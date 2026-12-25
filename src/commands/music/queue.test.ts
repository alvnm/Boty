// ===== PRUEBAS: /queue, /skip, /clear Y /stop (SIN DISCORD NI RED) =====
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ChatInputCommandInteraction, EmbedBuilder, Guild } from 'discord.js';
import { queueCommand, injectQueueDeps } from '@/commands/music/queue.js';
import { skipCommand, injectSkipDeps } from '@/commands/music/skip.js';
import { clearCommand, injectClearDeps } from '@/commands/music/clear.js';
import { stopCommand, injectStopDeps } from '@/commands/music/stop.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import type { IMusicService } from '@/services/YTMusicService.js';
import type { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { createTrack } from '@/structures/Track.js';
import type { CommandModule } from '@/types/command.js';

function song(n: number, extra: { duration?: number; raw?: Record<string, unknown> } = {}) {
  return createTrack({
    title: `Canción ${n}`, author: 'Artista', duration: 100, source: 'youtube_music',
    url: `https://music.youtube.com/watch?v=${n}`, requestedBy: 'user-1', requestedAt: 0, ...extra,
  });
}

function setup(count: number) {
  const queueManager = new QueueManager();
  const musicPlayer = new MusicPlayer({
    queueManager,
    // Sin conexión posible: aquí solo importa lo que queda en la cola
    voiceManager: {
      getPlayer: () => undefined,
      connect: async () => { throw new Error('sin voz'); },
      disconnect: async () => {},
    } as unknown as VoiceConnectionManager,
    musicService: { openAudio: () => new Promise(() => {}) } as unknown as IMusicService,
    hasListeners: () => true,
    getChannel: async () => null,
  });
  const queue = queueManager.getQueue('guild-1');
  queue.add(Array.from({ length: count }, (_, i) => song(i + 1)));
  // El bot está en el canal de voz y quien usa los comandos también
  queueManager.getState('guild-1').updateVoiceState({ connected: true, channelId: 'voz-1' });

  injectQueueDeps({ queueManager });
  injectSkipDeps({ queueManager, musicPlayer });
  injectClearDeps({ queueManager, musicPlayer });
  injectStopDeps({ queueManager, musicPlayer });

  const run = async (command: CommandModule, option: number | null = null) => {
    let reply!: { content?: string; embeds?: EmbedBuilder[] };
    await command.execute({
      guildId: 'guild-1',
      member: { voice: { channel: { id: 'voz-1' } } },
      options: { getInteger: () => option },
      reply: async (value: typeof reply) => { reply = value; },
    } as unknown as ChatInputCommandInteraction);
    const embed = reply.embeds?.[0].toJSON();
    const field = (name: string): string | undefined =>
      embed?.fields?.find((f: { name: string }) => f.name.includes(name))?.value;
    return { reply, embed, field };
  };

  return { run, queue, musicPlayer };
}

beforeEach(() => {
  vi.stubEnv('DISCORD_TOKEN', 'prueba');
  vi.stubEnv('DISCORD_CLIENT_ID', '123456789012345678');
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('/queue', () => {
  it('separa la actual de las pendientes, numeradas desde 1', async () => {
    const { run } = setup(3);

    const { field } = await run(queueCommand);

    expect(field('Reproduciendo')).toContain('Canción 1');
    expect(field('Próximas')).not.toContain('Canción 1');
    expect(field('Próximas')!.split('\n')).toEqual([
      expect.stringMatching(/^1\. .*Canción 2/),
      expect.stringMatching(/^2\. .*Canción 3/),
    ]);
  });

  it('numera de forma continua entre páginas', async () => {
    const { run } = setup(26);

    const { field } = await run(queueCommand, 3);

    expect(field('Próximas')!.split('\n')[0]).toMatch(/^21\. .*Canción 22/);
    expect(field('Próximas')!.split('\n')).toHaveLength(5);
  });

  it('muestra los directos como «En vivo»', async () => {
    const { run, queue } = setup(0);
    const live = { duration: 0, raw: { isLive: true } };
    queue.add([song(1, live), song(2, live)]);

    const { field } = await run(queueCommand);

    expect(field('Reproduciendo')).toContain('En vivo');
    expect(field('Próximas')).toContain('En vivo');
    expect(field('Próximas')).not.toContain('0:00');
  });

  it('con solo la actual no muestra pendientes', async () => {
    const { run } = setup(1);

    const { field } = await run(queueCommand);

    expect(field('Reproduciendo')).toContain('Canción 1');
    expect(field('Próximas')).toBeUndefined();
  });

  it('avisa si no hay nada', async () => {
    const { run } = setup(0);

    expect((await run(queueCommand)).reply.content).toContain('vacía');
  });
});

describe('/skip', () => {
  it('la posición es la que muestra /queue', async () => {
    const { run, queue } = setup(14);
    const shown = (await run(queueCommand, 2)).field('Próximas')!.split('\n')[1];
    expect(shown).toMatch(/^12\. .*Canción 13/);

    await run(skipCommand, 12);

    expect(queue.current?.title).toBe('Canción 13');
  });

  it('una posición inexistente da error sin alterar la cola', async () => {
    const { run, queue } = setup(3);

    const { reply } = await run(skipCommand, 3);

    expect(reply.content).toContain('Posición inválida');
    expect(queue.current?.title).toBe('Canción 1');
    expect(queue.length).toBe(2);
  });
});

describe('/clear', () => {
  it('quita las pendientes y conserva la actual', async () => {
    const { run, queue } = setup(3);

    const { embed } = await run(clearCommand);

    expect(embed?.description).toContain('**2**');
    expect(queue.current?.title).toBe('Canción 1');
    expect(queue.length).toBe(0);
  });

  it('avisa si no hay pendientes', async () => {
    const { run, queue } = setup(1);

    expect((await run(clearCommand)).reply.content).toContain('No hay canciones pendientes');
    expect(queue.current?.title).toBe('Canción 1');
  });
});

describe('/stop', () => {
  it('actúa aunque la canción todavía se esté buscando', async () => {
    const { run, musicPlayer, queue } = setup(0);
    let found!: () => void;
    const adding = musicPlayer.add({ id: 'guild-1' } as unknown as Guild, () =>
      new Promise((resolve) => { found = () => resolve([song(1)]); }));

    const { embed } = await run(stopCommand);
    found();

    expect(embed?.title).toContain('detenida');
    await expect(adding).resolves.toMatchObject({ status: 'cancelled' });
    expect(queue.isEmpty).toBe(true);
  });
});

describe('/queue con textos que no caben', () => {
  it('la cola y la canción actual cumplen el límite de 1024 y siguen mostrando las 10 numeradas', async () => {
    const { run, queue } = setup(0);
    const huge = { duration: 99_999 * 3_600 };
    const longText = (c: string) => ({ title: c.repeat(400), author: c.repeat(400) });
    queue.add(Array.from({ length: 101 }, (_, i) => createTrack({
      ...longText('ñ'), duration: huge.duration, source: 'youtube_music',
      url: `https://music.youtube.com/watch?v=${i}`, requestedBy: 'user-1', requestedAt: 0,
    })));

    const { field } = await run(queueCommand, 10);

    const upcoming = field('Próximas')!;
    expect(upcoming.length).toBeLessThanOrEqual(1024);
    expect(upcoming.split('\n')).toHaveLength(10);
    expect(upcoming.split('\n')[0]).toMatch(/^91\. /);
    expect(upcoming.split('\n')[9]).toMatch(/^100\. /);
    expect(field('Reproduciendo')!.length).toBeLessThanOrEqual(1024);
  });
});
