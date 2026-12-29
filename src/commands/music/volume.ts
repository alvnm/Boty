// ===== COMANDO /volume =====
import { SlashCommandBuilder, InteractionContextType, ChatInputCommandInteraction, EmbedBuilder } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { guardVoiceAccess } from './voiceAccess.js';

export interface VolumeCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

export const volumeData = new SlashCommandBuilder()
  .setName('volume')
  .setDescription('Cambia o muestra el volumen de reproducción (0-100)')
  .setContexts(InteractionContextType.Guild)
  .addIntegerOption((option) =>
    option
      .setName('nivel')
      .setDescription('Nivel de volumen (0-100)')
      .setRequired(false)
      .setMinValue(0)
      .setMaxValue(100),
  );

async function execute(deps: VolumeCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  const level = interaction.options.getInteger('nivel');
  const state = deps.queueManager.getState(guildId);
  const queue = state.queue;

  if (level === null) {
    const embed = new EmbedBuilder()
      .setColor(0x1db954)
      .setTitle('🔊 Volumen actual')
      .setDescription(`**${Math.round(queue.volume * 100)}%**`)
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
    return;
  }

  if (!(await guardVoiceAccess(interaction, deps, { canBring: false }))) return;

  // Discord solo entrega enteros entre 0 y 100 (setMinValue/setMaxValue)
  deps.musicPlayer.setVolume(guildId, level / 100);

  const embed = new EmbedBuilder()
    .setColor(0x1db954)
    .setTitle('🔊 Volumen cambiado')
    .setDescription(`**${level}%**`)
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}

export function createVolumeCommand(deps: VolumeCommandDeps): CommandModule {
  return {
    data: volumeData,
    execute: (interaction) => execute(deps, interaction),
  };
}
