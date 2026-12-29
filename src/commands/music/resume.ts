// ===== COMANDO /resume =====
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

export interface ResumeCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

export const resumeData = new SlashCommandBuilder()
  .setName('resume')
  .setDescription('Reanuda la reproducción pausada')
  .setContexts(InteractionContextType.Guild);

async function execute(deps: ResumeCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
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
      .setColor(0x1db954)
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

export function createResumeCommand(deps: ResumeCommandDeps): CommandModule {
  return {
    data: resumeData,
    execute: (interaction) => execute(deps, interaction),
  };
}
