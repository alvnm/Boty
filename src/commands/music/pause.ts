// ===== COMANDO /pause =====
import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';

interface PauseCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

let deps!: PauseCommandDeps;

export function injectPauseDeps(d: PauseCommandDeps): void {
  deps = d;
}

const data = new SlashCommandBuilder()
  .setName('pause')
  .setDescription('Pausa la reproducción actual');

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  const state = deps.queueManager.getState(guildId);

  if (!state.queue.isPlaying) {
    await interaction.reply({
      content: '❌ No hay nada reproduciéndose.',
      ephemeral: true,
    });
    return;
  }

  if (state.playbackState === 'paused') {
    await interaction.reply({
      content: '⏸️ La reproducción ya está pausada.',
      ephemeral: true,
    });
    return;
  }

  const success = deps.musicPlayer.pause(guildId);

  if (success) {
    const embed = new EmbedBuilder()
      .setColor(0xFFA500)
      .setTitle('⏸️ Reproducción pausada')
      .setDescription(`**${state.queue.currentTrack?.title ?? 'Desconocido'}**`)
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
  } else {
    await interaction.reply({
      content: '❌ No se pudo pausar la reproducción.',
      ephemeral: true,
    });
  }
}

export const pauseCommand: CommandModule = { data, execute };