// ===== EVENTO VOICE STATE UPDATE (ÚNICO MANEJADOR DE CAMBIOS DE VOZ) =====
import { VoiceState, Client } from 'discord.js';
import type { EventModule } from '@/types/event.js';
import { QueueManager } from '@/services/QueueManager.js';
import { VoiceConnectionManager } from '@/services/VoiceConnectionManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';

interface VoiceStateDeps {
  queueManager: QueueManager;
  voiceManager: VoiceConnectionManager;
  musicPlayer: MusicPlayer;
}

let deps!: VoiceStateDeps;

export function injectVoiceStateDeps(d: VoiceStateDeps): void {
  deps = d;
}

const voiceStateUpdateEvent: EventModule = {
  name: 'voiceStateUpdate',
  execute: async (client: Client, ...args: unknown[]) => {
    const oldState = args[0] as VoiceState;
    const newState = args[1] as VoiceState;
    const { queueManager, voiceManager, musicPlayer } = deps;

    const guildId = newState.guild.id;

    if (!queueManager.hasState(guildId)) return;

    const state = queueManager.getState(guildId);

    // 1. Bot expulsado o movido (`id` está aunque el miembro no esté en caché)
    if (newState.id === client.user?.id) {
      if (!newState.channelId && oldState.channelId) {
        // Sin reproductor, el aviso es de una salida propia (/stop o conexión fallida),
        // que puede llegar cuando ya se está abriendo la siguiente
        if (!voiceManager.getPlayer(guildId)) return;
        console.log(`[VoiceStateUpdate] Bot desconectado de guild ${guildId}`);
        await musicPlayer.close(guildId, 'kicked');
      } else if (newState.channelId && newState.channelId !== oldState.channelId) {
        console.log(`[VoiceStateUpdate] Bot movido a ${newState.channelId} en guild ${guildId}`);
        state.updateVoiceState({ channelId: newState.channelId });
      }
      return;
    }

    // 2. Alguien salió del canal del bot. Sin conexión, el canal guardado no cuenta
    const botChannelId = state.voiceState.channelId;
    if (!voiceManager.getConnection(guildId) || !botChannelId) return;
    if (oldState.channelId !== botChannelId || newState.channelId === botChannelId) return;

    const channel = client.channels.cache.get(botChannelId);
    if (channel?.isVoiceBased() && channel.members.filter((m) => !m.user.bot).size === 0) {
      console.log(`[VoiceStateUpdate] Canal vacío en guild ${guildId}, desconectando...`);
      await musicPlayer.close(guildId, 'empty-channel');
    }
  },
};

export { voiceStateUpdateEvent };
