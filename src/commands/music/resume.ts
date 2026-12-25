// ===== COMANDO /resume =====
import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder, MessageFlags } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { guardVoiceAccess } from './voiceAccess.js';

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
  // Sin canal (p. ej. tras un fallo de conexión) solo se puede continuar si hay algo en cola
  if (!(await guardVoiceAccess(interaction, deps, { canBring: !!state.queue.current }))) return;

  if (!state.queue.current) {
    await interaction.reply({
      content: '❌ No hay nada en cola para reanudar.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (state.playbackState === 'playing') {
    await interaction.reply({
      content: '▶️ La reproducción ya está en curso.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const success = deps.musicPlayer.resume(guildId);

  if (success) {
    const embed = new EmbedBuilder()
      .setColor(0x1DB954)
      .setTitle('▶️ Reproducción reanudada')
      .setDescription(`**${state.queue.current?.title ?? 'Desconocido'}**`)
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
  } else {
    await interaction.reply({
      content: '❌ No se pudo reanudar la reproducción.',
      flags: MessageFlags.Ephemeral,
    });
  }
}

export const resumeCommand: CommandModule = { data, execute };