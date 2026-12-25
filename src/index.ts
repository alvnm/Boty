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
import { interactionCreateEvent } from '@/events/interactionCreate.js';
import { voiceStateUpdateEvent, injectVoiceStateDeps, channelHasListeners } from '@/events/voiceStateUpdate.js';
import { errorEvent, warnEvent, debugEvent } from '@/events/error.js';
import { aplicarNivelLog } from '@/utils/logLevel.js';
import { crearApagado } from '@/utils/apagado.js';

// ===== CARGA DE CONFIGURACIÓN =====
loadConfig();
const config = getConfig();
aplicarNivelLog(console, config.LOG_LEVEL);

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

// ===== INYECCIÓN DE DEPENDENCIAS A COMANDOS =====
const { injectPlayDeps } = await import('@/commands/music/play.js');
injectPlayDeps({ musicService, queueManager, musicPlayer });

const { injectPauseDeps } = await import('@/commands/music/pause.js');
injectPauseDeps({ queueManager, musicPlayer });

const { injectResumeDeps } = await import('@/commands/music/resume.js');
injectResumeDeps({ queueManager, musicPlayer });

const { injectSkipDeps } = await import('@/commands/music/skip.js');
injectSkipDeps({ queueManager, musicPlayer });

const { injectStopDeps } = await import('@/commands/music/stop.js');
injectStopDeps({ queueManager, musicPlayer });

const { injectQueueDeps } = await import('@/commands/music/queue.js');
injectQueueDeps({ queueManager });

const { injectNowPlayingDeps } = await import('@/commands/music/nowplaying.js');
injectNowPlayingDeps({ queueManager, musicPlayer });

const { injectVolumeDeps } = await import('@/commands/music/volume.js');
injectVolumeDeps({ queueManager, musicPlayer });

const { injectLoopDeps } = await import('@/commands/music/loop.js');
injectLoopDeps({ queueManager, musicPlayer });

const { injectClearDeps } = await import('@/commands/music/clear.js');
injectClearDeps({ queueManager, musicPlayer });

// ===== REGISTRO DE EVENTOS =====
client.once(readyEvent.name, (...args) => readyEvent.execute(client, ...args));
client.on(interactionCreateEvent.name, (...args) => interactionCreateEvent.execute(client, ...args));
client.on(errorEvent.name, (...args) => errorEvent.execute(client, ...args));
client.on(warnEvent.name, (...args) => warnEvent.execute(client, ...args));
if (config.LOG_LEVEL === 'debug') {
  client.on(debugEvent.name, (...args) => debugEvent.execute(client, ...args));
}

injectVoiceStateDeps({ queueManager, voiceManager, musicPlayer });
client.on(voiceStateUpdateEvent.name, (...args) => voiceStateUpdateEvent.execute(client, ...args));

// ===== MANEJO DE ERRORES GLOBALES =====
process.on('unhandledRejection', (reason) => {
  console.error('[Process] Unhandled Rejection:', reason);
});

// Un solo camino de apagado: 0 para SIGINT/SIGTERM, 1 tras una excepción no capturada
const apagar = crearApagado({
  cerrarSesiones: () => musicPlayer.closeAll('shutdown'),
  destruirCliente: () => client.destroy(),
  salir: (codigo) => process.exit(codigo),
});

process.on('uncaughtException', (error) => {
  console.error('[Process] Uncaught Exception:', error);
  void apagar(1);
});

process.on('SIGINT', () => {
  console.log('\n[Shutdown] Cerrando bot...');
  void apagar(0);
});
process.on('SIGTERM', () => {
  console.log('\n[Shutdown] Cerrando bot...');
  void apagar(0);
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