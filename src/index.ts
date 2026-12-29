// ===== PUNTO DE ENTRADA PRINCIPAL =====
import 'dotenv/config';
import {
  Client,
  GatewayIntentBits,
  TextChannel,
} from 'discord.js';
import { loadConfig, getConfig } from '@/config/index.js';
import { QueueManager } from '@/services/QueueManager.js';
import { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { YTMusicService } from '@/services/YTMusicService.js';
import { readyEvent } from '@/events/ready.js';
import { createInteractionCreateEvent } from '@/events/interactionCreate.js';
import { createVoiceStateUpdateEvent, channelHasListeners } from '@/events/voiceStateUpdate.js';
import { errorEvent, warnEvent, debugEvent } from '@/events/error.js';
import { applyLogLevel } from '@/utils/logLevel.js';
import { createShutdown } from '@/utils/shutdown.js';

// ===== CARGA DE CONFIGURACIÓN =====
loadConfig();
const config = getConfig();
applyLogLevel(console, config.LOG_LEVEL);

// ===== CLIENTE DISCORD =====
// Solo intents no privilegiados: los comandos llegan como interacciones y el bot
// solo escucha cambios de voz. No se lee el contenido de los mensajes.
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
  ],
});

// ===== SERVICIOS =====
const musicService = new YTMusicService({
  cookies: config.YTMUSIC_COOKIES,
  cookiesFile: config.YTMUSIC_COOKIES_FILE,
});

const queueManager = new QueueManager({
  maxQueueSize: config.MAX_QUEUE_SIZE,
  defaultVolume: config.DEFAULT_VOLUME,
  defaultLoopMode: 'off',
});

const voiceManager: VoiceConnectionManager = new VoiceConnectionManager(queueManager, {
  onLost: (guildId) => musicPlayer.close(guildId, 'connection-lost'),
});
const musicPlayer: MusicPlayer = new MusicPlayer({
  queueManager,
  voiceManager,
  musicService,
  getChannel: async (channelId) => {
    const channel = client.channels.cache.get(channelId);
    return channel?.isTextBased() ? (channel as TextChannel) : null;
  },
  hasListeners: (channelId) => channelHasListeners(client, channelId),
  idleTimeoutMs: config.VOICE_IDLE_TIMEOUT,
});

// ===== REGISTRO DE EVENTOS =====
const interactionCreateEvent = createInteractionCreateEvent({ musicService, queueManager, musicPlayer });
const voiceStateUpdateEvent = createVoiceStateUpdateEvent({ queueManager, voiceManager, musicPlayer });

client.once(readyEvent.name, (...args) => readyEvent.execute(client, ...args));
client.on(interactionCreateEvent.name, (...args) => interactionCreateEvent.execute(client, ...args));
client.on(errorEvent.name, (...args) => errorEvent.execute(client, ...args));
client.on(warnEvent.name, (...args) => warnEvent.execute(client, ...args));
if (config.LOG_LEVEL === 'debug') {
  client.on(debugEvent.name, (...args) => debugEvent.execute(client, ...args));
}

client.on(voiceStateUpdateEvent.name, (...args) => voiceStateUpdateEvent.execute(client, ...args));

// ===== MANEJO DE ERRORES GLOBALES =====
process.on('unhandledRejection', (reason) => {
  console.error('[Process] Unhandled Rejection:', reason);
});

// Un solo camino de apagado: 0 para SIGINT/SIGTERM, 1 tras una excepción no capturada
const shutdown = createShutdown({
  closeSessions: () => musicPlayer.closeAll('shutdown'),
  destroyClient: () => client.destroy(),
  exit: (code) => process.exit(code),
});

process.on('uncaughtException', (error) => {
  console.error('[Process] Uncaught Exception:', error);
  void shutdown(1);
});

process.on('SIGINT', () => {
  console.log('\n[Shutdown] Cerrando bot...');
  void shutdown(0);
});
process.on('SIGTERM', () => {
  console.log('\n[Shutdown] Cerrando bot...');
  void shutdown(0);
});

// ===== INICIO =====
async function main(): Promise<void> {
  try {
    await musicService.initialize();
    await client.login(config.DISCORD_TOKEN);
  } catch (error) {
    console.error('[Main] Error fatal:', error);
    process.exit(1);
  }
}

main();