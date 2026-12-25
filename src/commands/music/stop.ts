// ===== COMANDO /stop =====
import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder, MessageFlags } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { guardVoiceAccess } from './voiceAccess.js';

interface StopCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

let deps!: StopCommandDeps;

export function injectStopDeps(d: StopCommandDeps): void {
  deps = d;
}

const data = new SlashCommandBuilder()
  .setName('stop')
  .setDescription('Detiene la reproducción, limpia la cola y desconecta el bot');

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  if (!(await guardVoiceAccess(interaction, deps, { canBring: false }))) return;
  const state = deps.queueManager.getState(guildId);

  if (!state.voiceState.connected && !state.connecting && state.queue.isEmpty && !deps.musicPlayer.isBusy(guildId)) {
    await interaction.reply({
      content: '❌ No hay nada reproduciéndose ni en cola.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await deps.musicPlayer.close(guildId, 'stop');

  const embed = new EmbedBuilder()
    .setColor(0xED4245)
    .setTitle('⏹️ Reproducción detenida')
    .setDescription('Cola limpiada y bot desconectado del canal de voz.')
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}

export const stopCommand: CommandModule = { data, execute };