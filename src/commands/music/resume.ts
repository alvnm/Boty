// ===== COMANDO /resume =====
import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';

interface ResumeCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

let deps!: ResumeCommandDeps;

export function injectResumeDeps(d: ResumeCommandDeps): void {
  deps = d;
}

const data = new SlashCommandBuilder()
  .setName('resume')
  .setDescription('Reanuda la reproducción pausada');

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  const state = deps.queueManager.getState(guildId);

  if (!state.queue.isPlaying) {
    await interaction.reply({
      content: '❌ No hay nada en cola para reanudar.',
      ephemeral: true,
    });
    return;
  }

  if (state.playbackState === 'playing') {
    await interaction.reply({
      content: '▶️ La reproducción ya está en curso.',
      ephemeral: true,
    });
    return;
  }

  const success = deps.musicPlayer.resume(guildId);

  if (success) {
    const embed = new EmbedBuilder()
      .setColor(0x1DB954)
      .setTitle('▶️ Reproducción reanudada')
      .setDescription(`**${state.queue.currentTrack?.title ?? 'Desconocido'}**`)
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
  } else {
    await interaction.reply({
      content: '❌ No se pudo reanudar la reproducción.',
      ephemeral: true,
    });
  }
}

export const resumeCommand: CommandModule = { data, execute };