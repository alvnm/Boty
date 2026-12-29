// ===== PRUEBAS: RECHAZO DE COMANDOS FUERA DE UN SERVIDOR =====
import { describe, it, expect, vi } from 'vitest';
import type { Client } from 'discord.js';
import { createInteractionCreateEvent } from '@/events/interactionCreate.js';
import type { MusicCommandDeps } from '@/commands/music/index.js';

describe('evento de interacciones fuera de un servidor', () => {
  it('rechaza el comando en mensajes directos sin ejecutarlo', async () => {
    const getState = vi.fn();
    const deps = { musicService: {}, musicPlayer: {}, queueManager: { getState } } as unknown as MusicCommandDeps;
    const event = createInteractionCreateEvent(deps);
    const reply = vi.fn<(payload: { content: string }) => Promise<void>>(async () => {});

    await event.execute({} as Client, {
      commandName: 'queue',
      guildId: null,
      options: { getInteger: () => null },
      isAutocomplete: () => false,
      isChatInputCommand: () => true,
      reply,
    });

    expect(reply).toHaveBeenCalledOnce();
    expect(reply.mock.calls[0][0].content).toContain('solo funciona en servidores');
    expect(getState).not.toHaveBeenCalled();
  });
});
