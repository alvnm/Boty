// ===== COMANDO /loop =====
import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { guardVoiceAccess } from './voiceAccess.js';
import type { LoopMode } from '@/types/index.js';

interface LoopCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

let deps!: LoopCommandDeps;

export function injectLoopDeps(d: LoopCommandDeps): void {
  deps = d;
}

const data = new SlashCommandBuilder()
  .setName('loop')
  .setDescription('Cambia el modo de bucle de la cola')
  .addStringOption(option =>
    option
      .setName('modo')
      .setDescription('Modo de bucle')
      .setRequired(false)
      .addChoices(
        { name: '❌ Apagado', value: 'off' },
        { name: '🔂 Repetir pista actual', value: 'track' },
        { name: '🔁 Repetir toda la cola', value: 'queue' }
      )
  );

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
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
      .setColor(0x1DB954)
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
    .setColor(0x1DB954)
    .setTitle('🔁 Modo de bucle cambiado')
    .setDescription(modeLabels[mode])
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}

export const loopCommand: CommandModule = { data, execute };