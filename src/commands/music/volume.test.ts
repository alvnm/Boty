// ===== PRUEBAS: /volume (SIN DISCORD NI RED) =====
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ChatInputCommandInteraction } from 'discord.js';
import { createVolumeCommand } from '@/commands/music/volume.js';
import { Queue } from '@/structures/Queue.js';

function setup(level: number | null) {
  const setVolume = vi.fn();
  const queue = new Queue();
  const state = {
    queue,
    voiceState: { connected: true, channelId: 'A' },
    connecting: false,
    updateVoiceState: vi.fn(),
  };
  const command = createVolumeCommand({
    queueManager: { hasState: () => true, getState: () => state } as never,
    musicPlayer: { setVolume, isBusy: () => false } as never,
  });

  return async () => {
    const reply = vi.fn();
    await command.execute({
      guildId: 'guild-1',
      options: { getInteger: () => level },
      member: { voice: { channel: { id: 'A' } } },
      reply,
    } as unknown as ChatInputCommandInteraction);
    const payload = reply.mock.calls[0][0] as { embeds?: { toJSON(): { title?: string; description?: string } }[] };
    return { setVolume, reply, embed: payload.embeds?.[0].toJSON() };
  };
}

beforeEach(() => {
  vi.stubEnv('DISCORD_TOKEN', 'prueba');
  vi.stubEnv('DISCORD_CLIENT_ID', '123456789012345678');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('/volume con nivel', () => {
  it.each([
    [0, 0, '**0%**'],
    [50, 0.5, '**50%**'],
    [100, 1, '**100%**'],
  ])('nivel %i: fija el volumen en %s y responde %s', async (level, volume, description) => {
    const { setVolume, reply, embed } = await setup(level)();

    expect(setVolume).toHaveBeenCalledWith('guild-1', volume);
    expect(embed).toMatchObject({ title: '🔊 Volumen cambiado', description });
    expect(reply).toHaveBeenCalledTimes(1);
  });
});

describe('/volume sin nivel', () => {
  it('muestra el volumen actual sin cambiarlo', async () => {
    const { setVolume, embed } = await setup(null)();

    expect(setVolume).not.toHaveBeenCalled();
    expect(embed).toMatchObject({ title: '🔊 Volumen actual', description: '**50%**' });
  });
});
