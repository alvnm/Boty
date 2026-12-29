// ===== COMANDO /shuffle =====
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
import { truncate } from '@/utils/format.js';

export interface ShuffleCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

export const shuffleData = new SlashCommandBuilder()
  .setName('shuffle')
  .setDescription('Mezcla las canciones pendientes (la actual sigue sonando)')
  .setContexts(InteractionContextType.Guild);

async function execute(deps: ShuffleCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  if (!(await guardVoiceAccess(interaction, deps, { canBring: false, editsQueue: true }))) return;
  const queue = deps.queueManager.getQueue(guildId);

  if (queue.length < 2) {
    await interaction.reply({
      content:
        queue.length === 0
          ? '📭 No hay canciones pendientes.'
          : '📭 Solo hay una canción pendiente: no hay nada que mezclar.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const shuffled = deps.musicPlayer.shuffle(guildId);
  const next = queue.upcoming[0]!;

  const embed = new EmbedBuilder()
    .setColor(0x1db954)
    .setTitle('🔀 Cola mezclada')
    .setDescription(
      `Se mezclaron **${shuffled}** canciones.\n` +
        `La primera ahora es **[${truncate(next.title, 100)}](${next.url})**.`,
    )
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}

export function createShuffleCommand(deps: ShuffleCommandDeps): CommandModule {
  return {
    data: shuffleData,
    execute: (interaction) => execute(deps, interaction),
  };
}
