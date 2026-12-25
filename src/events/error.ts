// ===== EVENTOS DE ERROR =====
import { Events, Client } from 'discord.js';
import type { EventModule } from '@/types/event.js';

const errorEvent: EventModule = {
  name: Events.Error,
  execute: async (_client: Client, error: unknown) => {
    console.error('[Discord.js Error]', error);
  },
};

const warnEvent: EventModule = {
  name: Events.Warn,
  execute: async (_client: Client, warning: unknown) => {
    console.warn('[Discord.js Warn]', warning);
  },
};

const debugEvent: EventModule = {
  name: Events.Debug,
  execute: async (_client: Client, info: unknown) => {
    if (process.env.LOG_LEVEL === 'debug') {
      console.debug('[Discord.js Debug]', info);
    }
  },
};

export { errorEvent, warnEvent, debugEvent };