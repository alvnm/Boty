// ===== COMANDO /skip =====
import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { formatDuration } from '@/utils/format.js';

interface SkipCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

let deps!: SkipCommandDeps;

export function injectSkipDeps(d: SkipCommandDeps): void {
  deps = d;
}

const data = new SlashCommandBuilder()
  .setName('skip')
  .setDescription('Salta la canción actual')
  .addIntegerOption(option =>
    option
      .setName('position')
      .setDescription('Saltar a una posición específica en la cola (1 = siguiente)')
      .setRequired(false)
      .setMinValue(1)
  );

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  const position = interaction.options.getInteger('position');
  const state = deps.queueManager.getState(guildId);

  if (!state.queue.isPlaying) {
    await interaction.reply({
      content: '❌ No hay nada reproduciéndose.',
      ephemeral: true,
    });
    return;
  }

  const currentTrack = state.queue.currentTrack;

  if (position && position > 1) {
    const targetIndex = position - 1;
    const jumped = state.queue.jumpTo(targetIndex);

    if (jumped) {
      await deps.musicPlayer.play(interaction.guild!);

      const embed = new EmbedBuilder()
        .setColor(0x1DB954)
        .setTitle('⏭️ Saltado a posición')
        .setDescription(`**[${jumped.title}](${jumped.url})**\n${jumped.author}`)
        .addFields(
          { name: '⏱️ Duración', value: formatDuration(jumped.duration * 1000), inline: true },
          { name: '📋 Posición', value: `${position}`, inline: true }
        )
        .setThumbnail(jumped.thumbnail ?? null)
        .setTimestamp();

      await interaction.reply({ embeds: [embed] });
    } else {
      await interaction.reply({
        content: `❌ Posición inválida. La cola tiene ${state.queue.length} canciones.`,
        ephemeral: true,
      });
    }
    return;
  }

  const success = deps.musicPlayer.skip(guildId);

  if (success) {
    const embed = new EmbedBuilder()
      .setColor(0x1DB954)
      .setTitle('⏭️ Canción saltada')
      .setDescription(currentTrack ? `**[${currentTrack.title}](${currentTrack.url})**` : 'Canción actual')
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
  } else {
    await interaction.reply({
      content: '❌ No se pudo saltar la canción.',
      ephemeral: true,
    });
  }
}

export const skipCommand: CommandModule = { data, execute };