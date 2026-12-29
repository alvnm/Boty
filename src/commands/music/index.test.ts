// ===== PRUEBAS: DEFINICIONES Y FÁBRICA DE LOS COMANDOS DE MÚSICA (SIN DISCORD NI RED) =====
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Client } from 'discord.js';
import { createMusicCommands, musicCommandData, type MusicCommandDeps } from '@/commands/music/index.js';
import { createInteractionCreateEvent } from '@/events/interactionCreate.js';
import { QueueManager } from '@/services/QueueManager.js';

const DEPS = { musicService: {}, queueManager: {}, musicPlayer: {} } as unknown as MusicCommandDeps;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('comandos de música', () => {
  it('las definiciones están disponibles sin dependencias (para el despliegue)', () => {
    expect(musicCommandData.map((data) => data.toJSON().name)).toEqual([
      'play',
      'pause',
      'resume',
      'skip',
      'stop',
      'queue',
      'nowplaying',
      'volume',
      'loop',
      'clear',
      'remove',
      'shuffle',
    ]);
  });

  it('los comandos creados son exactamente los que se despliegan', () => {
    expect(createMusicCommands(DEPS).map((command) => command.data)).toEqual(musicCommandData);
  });

  it('olvidar una dependencia no compila (lo comprueba `npm run typecheck`)', () => {
    const incomplete = () => {
      // @ts-expect-error falta musicPlayer
      createMusicCommands({ musicService: DEPS.musicService, queueManager: DEPS.queueManager });
    };
    expect(incomplete).toBeTypeOf('function');
  });

  it('el evento de interacciones ejecuta los comandos con las dependencias recibidas', async () => {
    // QueueManager lee la configuración al crearse
    vi.stubEnv('DISCORD_TOKEN', 'prueba');
    vi.stubEnv('DISCORD_CLIENT_ID', '123456789012345678');
    const event = createInteractionCreateEvent({ ...DEPS, queueManager: new QueueManager() });
    const reply = vi.fn<(payload: { content: string }) => Promise<void>>(async () => {});

    await event.execute({} as Client, {
      commandName: 'queue',
      guildId: 'guild-1',
      options: { getInteger: () => null },
      isAutocomplete: () => false,
      isChatInputCommand: () => true,
      reply,
    });

    expect(reply).toHaveBeenCalledOnce();
    expect(reply.mock.calls[0][0].content).toContain('vacía');
  });
});
