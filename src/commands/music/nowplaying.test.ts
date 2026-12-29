// ===== PRUEBAS: /nowplaying DETALLADO (SIN DISCORD NI RED) =====
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ChatInputCommandInteraction, EmbedBuilder } from 'discord.js';
import { createNowPlayingCommand } from '@/commands/music/nowplaying.js';
import { createTrack } from '@/structures/Track.js';

function setup(raw: Record<string, unknown>) {
  const track = createTrack({
    title: 'Canción',
    author: 'Artista',
    duration: 200,
    source: 'youtube_music',
    url: 'https://music.youtube.com/watch?v=aaaaaaaaaa0',
    requestedBy: 'user-1',
    requestedAt: 0,
    raw,
  });
  const command = createNowPlayingCommand({
    queueManager: { getState: () => ({ queue: { volume: 0.5, loopMode: 'off', length: 0 } }) } as never,
    musicPlayer: { getNowPlaying: () => ({ track, progress: 0, duration: 200_000 }) } as never,
  });

  return async () => {
    let reply!: { embeds?: EmbedBuilder[] };
    await command.execute({
      guildId: 'guild-1',
      options: { getBoolean: () => true },
      guild: undefined,
      reply: async (value: typeof reply) => {
        reply = value;
      },
    } as unknown as ChatInputCommandInteraction);
    return reply.embeds![0].toJSON().fields!.map((f) => f.name);
  };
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

describe('/nowplaying detallado', () => {
  it('muestra solo los datos que la pista trae: ID del video, fuente y directo', async () => {
    const names = await setup({ videoId: 'aaaaaaaaaa0', isLive: false })();

    expect(names).toEqual(['⏱️ Progreso', '🔊 Volumen', '🔁 Bucle', '📋 En cola', '🆔 Video ID', '🎵 Fuente']);
  });

  it('añade «En vivo» solo si la pista es un directo', async () => {
    const names = await setup({ videoId: 'aaaaaaaaaa0', isLive: true })();

    expect(names).toContain('🔴 En vivo');
  });
});
