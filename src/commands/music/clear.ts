// ===== COMANDO /clear =====
import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';

interface ClearCommandDeps {
  queueManager: QueueManager;
}

let deps!: ClearCommandDeps;

export function injectClearDeps(d: ClearCommandDeps): void {
  deps = d;
}

const data = new SlashCommandBuilder()
  .setName('clear')
  .setDescription('Limpia la cola de reproducción (mantiene la canción actual)');

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  const state = deps.queueManager.getState(guildId);
  const queue = state.queue;

  if (queue.isEmpty) {
    await interaction.reply({
      content: '📭 La cola ya está vacía.',
      ephemeral: true,
    });
    return;
  }

  const removed = queue.clear(true);
  const removedCount = removed.length;

  const embed = new EmbedBuilder()
    .setColor(0xED4245)
    .setTitle('🗑️ Cola limpiada')
    .setDescription(`Se eliminaron **${removedCount}** canción(es) de la cola.`)
    .addFields(
      { name: '▶️ Reproduciendo', value: queue.currentTrack ? queue.currentTrack.title : 'Nada', inline: true },
      { name: '📋 Quedan en cola', value: `${queue.length}`, inline: true }
    )
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}

export const clearCommand: CommandModule = { data, execute };