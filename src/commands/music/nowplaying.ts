// ===== COMANDO /nowplaying =====
import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder, MessageFlags } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { formatDuration, formatTrackDuration, formatNumber, createProgressBar } from '@/utils/format.js';

interface NowPlayingCommandDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

let deps!: NowPlayingCommandDeps;

export function injectNowPlayingDeps(d: NowPlayingCommandDeps): void {
  deps = d;
}

const data = new SlashCommandBuilder()
  .setName('nowplaying')
  .setDescription('Muestra información de la canción actual')
  .addBooleanOption(option =>
    option
      .setName('detallado')
      .setDescription('Mostrar información extendida (metadatos completos)')
      .setRequired(false)
  );

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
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
  const progressPercent = duration > 0 ? progress / duration : 0;
  const progressBar = createProgressBar(progress, duration, 20, '━', '─');

  const embed = new EmbedBuilder()
    .setColor(0x1DB954)
    .setTitle('🎶 Reproduciendo ahora')
    .setURL(track.url)
    .setDescription(`**[${track.title}](${track.url})**\n${track.author}`)
    .setTimestamp();

  if (track.thumbnail) {
    embed.setThumbnail(track.thumbnail);
  }

  embed.addFields({
    name: '⏱️ Progreso',
    value: `\`${progressBar}\` ${formatDuration(progress)} / ${formatTrackDuration(track)}`,
    inline: false,
  });

  embed.addFields(
    { name: '🔊 Volumen', value: `${Math.round(queue.volume * 100)}%`, inline: true },
    { name: '🔁 Bucle', value: queue.loopMode === 'off' ? '❌ Apagado' : queue.loopMode === 'track' ? '🔂 Pista' : '🔁 Cola', inline: true },
    { name: '📋 En cola', value: `${queue.length} canciones`, inline: true }
  );

  if (detailed && track.raw) {
    const raw = track.raw;
    const extraFields: { name: string; value: string; inline: boolean }[] = [];

    if (raw.videoId) extraFields.push({ name: '🆔 Video ID', value: `\`${raw.videoId}\``, inline: true });
    if (raw.channelId) extraFields.push({ name: '📺 Canal ID', value: `\`${raw.channelId}\``, inline: true });
    if (raw.viewCount) extraFields.push({ name: '👁️ Vistas', value: formatNumber(raw.viewCount as number), inline: true });
    if (raw.uploadDate) extraFields.push({ name: '📅 Subido', value: new Date(raw.uploadDate as string).toLocaleDateString('es-ES'), inline: true });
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

export const nowPlayingCommand: CommandModule = { data, execute };