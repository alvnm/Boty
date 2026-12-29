// ===== EVENTO READY =====
import { Events, Client } from 'discord.js';
import type { EventModule } from '@/types/event.js';
import { deployCommands } from '@/commands/deploy.js';

const readyEvent: EventModule = {
  name: Events.ClientReady,
  once: true,
  execute: async (client: Client) => {
    console.log(`[Ready] ✅ Conectado como ${client.user?.tag} (${client.user?.id})`);
    console.log(`[Ready] 📡 En ${client.guilds.cache.size} servidor(es)`);

    if (process.env.NODE_ENV !== 'production') {
      try {
        await deployCommands();
      } catch (error) {
        console.error('[Ready] Error registrando comandos:', error);
      }
    }

    client.user?.setActivity('/play para música', { type: 2 });
  },
};

export { readyEvent };
