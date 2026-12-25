// ===== EVENTO VOICE STATE UPDATE =====
import { VoiceState, Client } from 'discord.js';
import type { EventModule } from '@/types/event.js';
import { QueueManager } from '@/services/QueueManager.js';
import { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';

// Inyectados desde index.ts
let queueManager!: QueueManager;
let voiceManager!: VoiceConnectionManager;
let musicPlayer!: MusicPlayer;
let client!: Client;

export function injectVoiceStateDeps(deps: {
  queueManager: QueueManager;
  voiceManager: VoiceConnectionManager;
  musicPlayer: MusicPlayer;
  discordClient: Client;
}): void {
  queueManager = deps.queueManager;
  voiceManager = deps.voiceManager;
  musicPlayer = deps.musicPlayer;
  client = deps.discordClient;
}

const voiceStateUpdateEvent: EventModule = {
  name: 'voiceStateUpdate',
  execute: async (_client: Client, ...args: unknown[]) => {
    const oldState = args[0] as VoiceState;
    const newState = args[1] as VoiceState;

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
  },
};

export { voiceStateUpdateEvent };