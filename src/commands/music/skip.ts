// ===== COMANDO /skip =====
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
import { formatTrackDuration } from '@/utils/format.js';

export interface SkipCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

export const skipData = new SlashCommandBuilder()
  .setName('skip')
  .setDescription('Salta la canción actual')
  .setContexts(InteractionContextType.Guild)
  .addIntegerOption((option) =>
    option
      .setName('position')
      .setDescription('Saltar a una posición específica en la cola (1 = siguiente)')
      .setRequired(false)
      .setMinValue(1),
  );

async function execute(deps: SkipCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  if (!(await guardVoiceAccess(interaction, deps, { canBring: false }))) return;
  const position = interaction.options.getInteger('position');
  const state = deps.queueManager.getState(guildId);

  const skipped = state.queue.current;

  if (!skipped) {
    await interaction.reply({
      content: '❌ No hay nada reproduciéndose.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const result = deps.musicPlayer.skip(guildId, position ?? undefined);

  if (!result) {
    await interaction.reply({
      content: `❌ Posición inválida. Hay ${state.queue.length} canción(es) pendientes.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const jumped = position === null ? null : result.current;
  const shown = jumped ?? skipped;
  const embed = new EmbedBuilder()
    .setColor(0x1db954)
    .setTitle(jumped ? '⏭️ Saltado a posición' : '⏭️ Canción saltada')
    .setDescription(`**[${shown.title}](${shown.url})**\n${shown.author}`)
    .setTimestamp();

  if (jumped) {
    embed
      .addFields(
        { name: '⏱️ Duración', value: formatTrackDuration(jumped), inline: true },
        { name: '📋 Posición', value: `${position}`, inline: true },
      )
      .setThumbnail(jumped.thumbnail ?? null);
  }

  await interaction.reply({ embeds: [embed] });
}

export function createSkipCommand(deps: SkipCommandDeps): CommandModule {
  return {
    data: skipData,
    execute: (interaction) => execute(deps, interaction),
  };
}
