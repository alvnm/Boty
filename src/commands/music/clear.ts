// ===== COMANDO /clear =====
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

export interface ClearCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

export const clearData = new SlashCommandBuilder()
  .setName('clear')
  .setDescription('Limpia la cola de reproducción (mantiene la canción actual)')
  .setContexts(InteractionContextType.Guild);

async function execute(deps: ClearCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  if (!(await guardVoiceAccess(interaction, deps, { canBring: false, editsQueue: true }))) return;
  const queue = deps.queueManager.getQueue(guildId);

  if (queue.length === 0) {
    await interaction.reply({
      content: '📭 No hay canciones pendientes.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const removedCount = deps.musicPlayer.clear(guildId);

  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle('🗑️ Cola limpiada')
    .setDescription(`Se eliminaron **${removedCount}** canción(es) de la cola.`)
    .addFields(
      { name: '▶️ Reproduciendo', value: queue.current?.title ?? 'Nada', inline: true },
      { name: '📋 Quedan en cola', value: `${queue.length}`, inline: true },
    )
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}

export function createClearCommand(deps: ClearCommandDeps): CommandModule {
  return {
    data: clearData,
    execute: (interaction) => execute(deps, interaction),
  };
}
