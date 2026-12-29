// ===== COMANDO /stop =====
import {
  SlashCommandBuilder,
  InteractionContextType,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { guardVoiceAccess } from './voiceAccess.js';

export interface StopCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

export const stopData = new SlashCommandBuilder()
  .setName('stop')
  .setDescription('Detiene la reproducción, limpia la cola y desconecta el bot')
  .setContexts(InteractionContextType.Guild);

async function execute(deps: StopCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  if (!(await guardVoiceAccess(interaction, deps, { canBring: false, editsQueue: true }))) return;
  const state = deps.queueManager.getState(guildId);

  if (!state.voiceState.connected && !state.connecting && state.queue.isEmpty && !deps.musicPlayer.isBusy(guildId)) {
    await interaction.reply({
      content: '❌ No hay nada reproduciéndose ni en cola.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await deps.musicPlayer.close(guildId, 'stop');

  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle('⏹️ Reproducción detenida')
    .setDescription('Cola limpiada y bot desconectado del canal de voz.')
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}

export function createStopCommand(deps: StopCommandDeps): CommandModule {
  return {
    data: stopData,
    execute: (interaction) => execute(deps, interaction),
  };
}
