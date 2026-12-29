// ===== CLIENTE DISCORD =====
import { Client, GatewayIntentBits } from 'discord.js';

/**
 * Crea el cliente de Discord. Solo intents no privilegiados: los comandos llegan como
 * interacciones y el bot solo escucha cambios de voz. No se lee el contenido de los mensajes.
 * Las menciones van desactivadas: un título no puede notificar a @everyone, @here, roles ni personas.
 */
export function createClient(): Client {
  return new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
    allowedMentions: { parse: [] },
  });
}
