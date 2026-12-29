// ===== COMANDO /loop =====
import { SlashCommandBuilder, InteractionContextType, ChatInputCommandInteraction, EmbedBuilder } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { guardVoiceAccess } from './voiceAccess.js';
import type { LoopMode } from '@/types/index.js';

export interface LoopCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

export const loopData = new SlashCommandBuilder()
  .setName('loop')
  .setDescription('Cambia el modo de bucle de la cola')
  .setContexts(InteractionContextType.Guild)
  .addStringOption((option) =>
    option
      .setName('modo')
      .setDescription('Modo de bucle')
      .setRequired(false)
      .addChoices(
        { name: '❌ Apagado', value: 'off' },
        { name: '🔂 Repetir pista actual', value: 'track' },
        { name: '🔁 Repetir toda la cola', value: 'queue' },
      ),
  );

async function execute(deps: LoopCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  const mode = interaction.options.getString('modo') as LoopMode | null;
  const state = deps.queueManager.getState(guildId);
  const queue = state.queue;

  if (!mode) {
    const modeLabels: Record<LoopMode, string> = {
      off: '❌ Apagado',
      track: '🔂 Repetir pista',
      queue: '🔁 Repetir cola',
    };

    const embed = new EmbedBuilder()
      .setColor(0x1db954)
      .setTitle('🔁 Modo de bucle actual')
      .setDescription(modeLabels[queue.loopMode])
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
    return;
  }

  if (!(await guardVoiceAccess(interaction, deps, { canBring: false }))) return;
  deps.musicPlayer.setLoopMode(guildId, mode);

  const modeLabels: Record<LoopMode, string> = {
    off: '❌ Apagado',
    track: '🔂 Repetir pista actual',
    queue: '🔁 Repetir toda la cola',
  };

  const embed = new EmbedBuilder()
    .setColor(0x1db954)
    .setTitle('🔁 Modo de bucle cambiado')
    .setDescription(modeLabels[mode])
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}

export function createLoopCommand(deps: LoopCommandDeps): CommandModule {
  return {
    data: loopData,
    execute: (interaction) => execute(deps, interaction),
  };
}
