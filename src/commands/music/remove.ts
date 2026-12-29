// ===== COMANDO /remove =====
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
import { truncate } from '@/utils/format.js';

export interface RemoveCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

export const removeData = new SlashCommandBuilder()
  .setName('remove')
  .setDescription('Quita una canción pendiente de la cola')
  .setContexts(InteractionContextType.Guild)
  .addIntegerOption((option) =>
    option.setName('position').setDescription('Posición en /queue (1 = siguiente)').setRequired(true).setMinValue(1),
  );

async function execute(deps: RemoveCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  if (!(await guardVoiceAccess(interaction, deps, { canBring: false, editsQueue: true }))) return;
  const position = interaction.options.getInteger('position', true);
  const queue = deps.queueManager.getQueue(guildId);

  const removed = deps.musicPlayer.remove(guildId, position);

  if (!removed) {
    await interaction.reply({
      content: `❌ Posición inválida. Hay ${queue.length} canción(es) pendientes.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle('🗑️ Canción quitada')
    .setDescription(`**[${truncate(removed.title, 100)}](${removed.url})**\n${truncate(removed.author, 50)}`)
    .addFields(
      { name: '📋 Posición', value: `${position}`, inline: true },
      { name: '📋 Quedan en cola', value: `${queue.length}`, inline: true },
    )
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}

export function createRemoveCommand(deps: RemoveCommandDeps): CommandModule {
  return {
    data: removeData,
    execute: (interaction) => execute(deps, interaction),
  };
}
