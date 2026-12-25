// ===== PUNTO DE ENTRADA PRINCIPAL =====
import 'dotenv/config';
import {
  Client,
  GatewayIntentBits,
  Partials,
  VoiceState,
  TextChannel,
  Guild,
  Events,
} from 'discord.js';
import { loadConfig, getConfig } from '@/config/index.js';
import { QueueManager } from '@/services/QueueManager.js';
import { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { YTMusicService } from '@/services/YTMusicService.js';
import { readyEvent } from '@/events/ready.js';
import { interactionCreateEvent } from '@/events/interactionCreate.js';
import { injectVoiceStateDeps } from '@/events/voiceStateUpdate.js';
import { errorEvent, warnEvent, debugEvent } from '@/events/error.js';

// ===== CARGA DE CONFIGURACIÓN =====
loadConfig();
const config = getConfig();

// ===== CLIENTE DISCORD =====
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel],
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
  idleTimeoutMs: config.VOICE_IDLE_TIMEOUT,
  onIdleDisconnect: async (guildId) => {
    await musicPlayer.stop(guildId);
    queueManager.deleteState(guildId);
    console.log(`[Idle] Desconectado por inactividad: ${guildId}`);
  },
});

const voiceManager = new VoiceConnectionManager(queueManager);
const musicPlayer = new MusicPlayer({
  queueManager,
  voiceManager,
  musicService,
  defaultNotifyChannel: (guildId) => queueManager.getState(guildId).textChannelId,
});

// Inyectar métodos de cliente en MusicPlayer
(musicPlayer as any).getGuild = async (guildId: string): Promise<Guild> => {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) throw new Error(`Guild ${guildId} no encontrado`);
  return guild;
};

(musicPlayer as any).getChannel = async (channelId: string): Promise<TextChannel | null> => {
  const channel = client.channels.cache.get(channelId);
  return channel?.isTextBased() ? channel as TextChannel : null;
};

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
injectClearDeps({ queueManager });

// ===== REGISTRO DE EVENTOS =====
client.once(readyEvent.name, (...args) => readyEvent.execute(client, ...args));
client.on(interactionCreateEvent.name, (...args) => interactionCreateEvent.execute(client, ...args));
client.on(errorEvent.name, (...args) => errorEvent.execute(client, ...args));
client.on(warnEvent.name, (...args) => warnEvent.execute(client, ...args));
if (config.LOG_LEVEL === 'debug') {
  client.on(debugEvent.name, (...args) => debugEvent.execute(client, ...args));
}

// Evento voiceStateUpdate requiere manejo especial
client.on(Events.VoiceStateUpdate, async (oldState: VoiceState, newState: VoiceState) => {
  const guildId = newState.guild.id;

  if (!queueManager.hasState(guildId)) return;

  const state = queueManager.getState(guildId);
  const botId = client.user?.id;

  // 1. Bot desconectado o movido
  if (newState.member?.id === botId) {
    if (!newState.channelId && oldState.channelId) {
      console.log(`[VoiceStateUpdate] Bot desconectado de guild ${guildId}`);
      state.updateVoiceState({ connected: false, channelId: undefined });
      state.setPlaybackState('idle');
      await musicPlayer.destroy(guildId);
    } else if (newState.channelId && newState.channelId !== oldState.channelId) {
      console.log(`[VoiceStateUpdate] Bot movido a ${newState.channelId} en guild ${guildId}`);
      state.updateVoiceState({ channelId: newState.channelId });
    }
    return;
  }

  // 2. Usuario humano salió del canal del bot
  const botChannelId = state.voiceState.channelId;
  if (botChannelId && oldState.channelId === botChannelId && newState.channelId !== botChannelId) {
    const channel = client.channels.cache.get(botChannelId);
    if (channel?.isVoiceBased()) {
      const humans = channel.members.filter(m => !m.user.bot);
      if (humans.size === 0) {
        console.log(`[VoiceStateUpdate] Canal vacío en guild ${guildId}, desconectando...`);
        await musicPlayer.stop(guildId);
        queueManager.deleteState(guildId);
      }
    }
  }
});

// Inyectar dependencias al handler de voiceStateUpdate (para access a client)
injectVoiceStateDeps({
  queueManager,
  voiceManager,
  musicPlayer,
  discordClient: client,
});

// ===== MANEJO DE ERRORES GLOBALES =====
process.on('unhandledRejection', (reason) => {
  console.error('[Process] Unhandled Rejection:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('[Process] Uncaught Exception:', error);
  shutdown().catch(() => process.exit(1));
});

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

async function shutdown(): Promise<void> {
  console.log('\n[Shutdown] Cerrando bot...');

  await musicPlayer.destroyAll();
  await voiceManager.disconnectAll();
  await queueManager.destroyAll();

  client.destroy();

  console.log('[Shutdown] ✅ Bot cerrado correctamente');
  process.exit(0);
}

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