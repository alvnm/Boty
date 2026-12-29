// ===== COMANDO /queue =====
import {
  SlashCommandBuilder,
  InteractionContextType,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { formatDurationSec, formatTrackDuration, formatQueueTracks, truncate } from '@/utils/format.js';

export interface QueueCommandDeps {
  queueManager: QueueManager;
}

export const queueData = new SlashCommandBuilder()
  .setName('queue')
  .setDescription('Muestra la cola de reproducción')
  .setContexts(InteractionContextType.Guild)
  .addIntegerOption((option) =>
    option
      .setName('pagina')
      .setDescription('Número de página (10 canciones por página)')
      .setRequired(false)
      .setMinValue(1),
  );

async function execute(deps: QueueCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  const page = interaction.options.getInteger('pagina') ?? 1;
  const state = deps.queueManager.getState(guildId);
  const queue = state.queue;

  const current = queue.current;

  if (!current) {
    await interaction.reply({
      content: '📭 La cola está vacía.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const tracksPerPage = 10;
  const totalPages = Math.max(1, Math.ceil(queue.length / tracksPerPage));
  const currentPage = Math.max(1, Math.min(page, totalPages));
  const start = (currentPage - 1) * tracksPerPage;
  const pageTracks = queue.upcoming.slice(start, start + tracksPerPage);

  const embed = new EmbedBuilder().setColor(0x1db954).setTitle('📋 Cola de reproducción').setTimestamp();

  embed.addFields({
    name: '▶️ Reproduciendo ahora',
    // Recortado como las pendientes: el campo tiene el mismo límite de 1024 caracteres
    value: `**[${truncate(current.title, 100)}](${current.url})** - ${truncate(current.author, 50)} \`[${formatTrackDuration(current)}]\``,
    inline: false,
  });

  if (pageTracks.length > 0) {
    embed.addFields({
      name: `🎵 Próximas (página ${currentPage}/${totalPages})`,
      // Misma numeración que /skip <posición>: 1 es la siguiente
      value: formatQueueTracks(pageTracks, start + 1),
      inline: false,
    });
  }

  const totalDuration = queue.upcoming.reduce((sum, t) => sum + t.duration, 0);
  embed.addFields(
    { name: '📊 Pendientes', value: `${queue.length} canciones • ${formatDurationSec(totalDuration)}`, inline: true },
    { name: '🔊 Volumen', value: `${Math.round(queue.volume * 100)}%`, inline: true },
    {
      name: '🔁 Bucle',
      value: queue.loopMode === 'off' ? '❌ Apagado' : queue.loopMode === 'track' ? '🔂 Pista' : '🔁 Cola',
      inline: true,
    },
  );

  if (current.thumbnail) {
    embed.setThumbnail(current.thumbnail);
  }

  await interaction.reply({ embeds: [embed] });
}

export function createQueueCommand(deps: QueueCommandDeps): CommandModule {
  return {
    data: queueData,
    execute: (interaction) => execute(deps, interaction),
  };
}
