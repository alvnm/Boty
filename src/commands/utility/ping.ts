// ===== COMANDO /ping =====
import {
  SlashCommandBuilder,
  InteractionContextType,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import type { CommandModule } from '@/types/command.js';

const data = new SlashCommandBuilder()
  .setName('ping')
  .setDescription('Verifica la latencia del bot')
  .setContexts(InteractionContextType.Guild);

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const sent = await interaction.reply({
    content: '🏓 Pong!',
    fetchReply: true,
    flags: MessageFlags.Ephemeral,
  });

  const latency = sent.createdTimestamp - interaction.createdTimestamp;
  const apiLatency = Math.round(interaction.client.ws.ping);

  const embed = new EmbedBuilder()
    .setColor(0x1db954)
    .setTitle('🏓 Pong!')
    .addFields(
      { name: '📡 Latencia del bot', value: `${latency}ms`, inline: true },
      { name: '💓 Latencia API', value: `${apiLatency}ms`, inline: true },
    )
    .setTimestamp();

  await interaction.editReply({ content: null, embeds: [embed] });
}

export const pingCommand: CommandModule = { data, execute };
