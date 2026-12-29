// ===== COMANDO /nowplaying =====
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
import { formatDurationSec, formatTrackDuration, createProgressBar } from '@/utils/format.js';

export interface NowPlayingCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

export const nowPlayingData = new SlashCommandBuilder()
  .setName('nowplaying')
  .setDescription('Muestra información de la canción actual')
  .setContexts(InteractionContextType.Guild)
  .addBooleanOption((option) =>
    option
      .setName('detallado')
      .setDescription('Mostrar información extendida (metadatos completos)')
      .setRequired(false),
  );

async function execute(deps: NowPlayingCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!;
  const detailed = interaction.options.getBoolean('detallado') ?? false;
  const state = deps.queueManager.getState(guildId);
  const queue = state.queue;

  const nowPlaying = deps.musicPlayer.getNowPlaying(guildId);

  if (!nowPlaying || !nowPlaying.track) {
    await interaction.reply({
      content: '❌ No hay nada reproduciéndose.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const { track, progress, duration } = nowPlaying;
  const progressBar = createProgressBar(progress, duration);

  const embed = new EmbedBuilder()
    .setColor(0x1db954)
    .setTitle('🎶 Reproduciendo ahora')
    .setURL(track.url)
    .setDescription(`**[${track.title}](${track.url})**\n${track.author}`)
    .setTimestamp();

  if (track.thumbnail) {
    embed.setThumbnail(track.thumbnail);
  }

  embed.addFields({
    name: '⏱️ Progreso',
    value: `\`${progressBar}\` ${formatDurationSec(progress / 1000)} / ${formatTrackDuration(track)}`,
    inline: false,
  });

  embed.addFields(
    { name: '🔊 Volumen', value: `${Math.round(queue.volume * 100)}%`, inline: true },
    {
      name: '🔁 Bucle',
      value: queue.loopMode === 'off' ? '❌ Apagado' : queue.loopMode === 'track' ? '🔂 Pista' : '🔁 Cola',
      inline: true,
    },
    { name: '📋 En cola', value: `${queue.length} canciones`, inline: true },
  );

  if (detailed && track.raw) {
    const raw = track.raw;
    const extraFields: { name: string; value: string; inline: boolean }[] = [];

    // Solo lo que la pista trae de verdad: el servicio de música guarda videoId e isLive
    if (raw.videoId) extraFields.push({ name: '🆔 Video ID', value: `\`${raw.videoId}\``, inline: true });
    if (raw.isLive) extraFields.push({ name: '🔴 En vivo', value: 'Sí', inline: true });
    if (track.source) extraFields.push({ name: '🎵 Fuente', value: track.source, inline: true });

    if (extraFields.length > 0) {
      embed.addFields(...extraFields);
    }
  }

  const requester = interaction.guild?.members.cache.get(track.requestedBy);
  embed.setFooter({ text: `Pedida por ${requester?.displayName ?? track.requestedBy} • ID: ${track.id.slice(0, 8)}` });

  await interaction.reply({ embeds: [embed] });
}

export function createNowPlayingCommand(deps: NowPlayingCommandDeps): CommandModule {
  return {
    data: nowPlayingData,
    execute: (interaction) => execute(deps, interaction),
  };
}
