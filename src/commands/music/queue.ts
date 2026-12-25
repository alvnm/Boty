// ===== COMANDO /queue =====
import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { formatDuration, formatQueueTracks, formatNumber } from '@/utils/format.js';

interface QueueCommandDeps {
  queueManager: QueueManager;
}

let deps!: QueueCommandDeps;

export function injectQueueDeps(d: QueueCommandDeps): void {
  deps = d;
}

const data = new SlashCommandBuilder()
  .setName('queue')
  .setDescription('Muestra la cola de reproducción')
  .addIntegerOption(option =>
    option
      .setName('pagina')
      .setDescription('Número de página (10 canciones por página)')
      .setRequired(false)
      .setMinValue(1)
  );

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  const page = interaction.options.getInteger('pagina') ?? 1;
  const state = deps.queueManager.getState(guildId);
  const queue = state.queue;

  if (queue.isEmpty) {
    await interaction.reply({
      content: '📭 La cola está vacía.',
      ephemeral: true,
    });
    return;
  }

  const tracksPerPage = 10;
  const totalPages = Math.ceil(queue.length / tracksPerPage);
  const currentPage = Math.max(1, Math.min(page, totalPages));
  const start = (currentPage - 1) * tracksPerPage;
  const end = Math.min(start + tracksPerPage, queue.length);

  const upcomingTracks = queue.allTracks.slice(start, end).map(t => ({
    title: t.title,
    author: t.author,
    duration: t.duration,
    url: t.url,
  }));

  const currentTrack = queue.currentTrack;
  const currentIndex = queue.currentIndexNum;

  const embed = new EmbedBuilder()
    .setColor(0x1DB954)
    .setTitle('📋 Cola de reproducción')
    .setTimestamp();

  if (currentTrack) {
    embed.addFields({
      name: '▶️ Reproduciendo ahora',
      value: `**[${currentTrack.title}](${currentTrack.url})** - ${currentTrack.author} \`[${formatDuration(currentTrack.duration * 1000)}]\``,
      inline: false,
    });
  }

  if (upcomingTracks.length > 0) {
    const queueText = formatQueueTracks(
      upcomingTracks,
      currentIndex - start,
      tracksPerPage
    );
    embed.addFields({
      name: `🎵 Próximas (página ${currentPage}/${totalPages})`,
      value: queueText,
      inline: false,
    });
  }

  const totalDuration = queue.allTracks.reduce((sum, t) => sum + t.duration, 0);
  embed.addFields(
    { name: '📊 Total', value: `${queue.length} canciones • ${formatDuration(totalDuration * 1000)}`, inline: true },
    { name: '🔊 Volumen', value: `${Math.round(queue.volume * 100)}%`, inline: true },
    { name: '🔁 Bucle', value: queue.loopMode === 'off' ? '❌ Apagado' : queue.loopMode === 'track' ? '🔂 Pista' : '🔁 Cola', inline: true }
  );

  if (currentTrack?.thumbnail) {
    embed.setThumbnail(currentTrack.thumbnail);
  }

  await interaction.reply({ embeds: [embed] });
}

export const queueCommand: CommandModule = { data, execute };