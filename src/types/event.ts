// ===== TIPOS DE EVENTOS =====
import { Client } from 'discord.js';

/** Tipo permisivo para nombres de eventos */
export type EventName = string;

export interface EventModule {
  name: EventName;
  once?: boolean;
  execute: (client: Client, ...args: unknown[]) => Promise<void>;
}
