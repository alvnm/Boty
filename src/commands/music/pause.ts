// ===== COMANDO /pause =====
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

export interface PauseCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

export const pauseData = new SlashCommandBuilder()
  .setName('pause')
  .setDescription('Pausa la reproducción actual')
  .setContexts(InteractionContextType.Guild);

async function execute(deps: PauseCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  if (!(await guardVoiceAccess(interaction, deps, { canBring: false }))) return;
  const state = deps.queueManager.getState(guildId);

  if (!state.queue.current) {
    await interaction.reply({
      content: '❌ No hay nada reproduciéndose.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (state.playbackState === 'paused') {
    // Si la puso el bot al quedarse solo, a partir de ahora es de quien la pide
    deps.musicPlayer.pause(guildId);
    await interaction.reply({
      content: '⏸️ La reproducción ya está pausada.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const success = deps.musicPlayer.pause(guildId);

  if (success) {
    const embed = new EmbedBuilder()
      .setColor(0xffa500)
      .setTitle('⏸️ Reproducción pausada')
      .setDescription(`**${state.queue.current?.title ?? 'Desconocido'}**`)
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
  } else {
    await interaction.reply({
      content: '❌ No se pudo pausar la reproducción.',
      flags: MessageFlags.Ephemeral,
    });
  }
}

export function createPauseCommand(deps: PauseCommandDeps): CommandModule {
  return {
    data: pauseData,
    execute: (interaction) => execute(deps, interaction),
  };
}
