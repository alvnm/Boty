// ===== COMANDO /play =====
import { SlashCommandBuilder, ChatInputCommandInteraction, AutocompleteInteraction, GuildMember, EmbedBuilder } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import type { QueueTrack } from '@/types';
import type { IMusicService } from '@/services/YTMusicService.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { validateSearchOptions, sanitizeSearchQuery, isYouTubeUrl } from '@/utils/validators.js';
import { formatDuration, truncate } from '@/utils/format.js';

interface PlayCommandDeps {
  musicService: IMusicService;
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

let deps!: PlayCommandDeps;

export function injectPlayDeps(d: PlayCommandDeps): void {
  deps = d;
}

const data = new SlashCommandBuilder()
  .setName('play')
  .setDescription('Reproduce una canción de YouTube/YouTube Music')
  .addStringOption(option =>
    option
      .setName('query')
      .setDescription('Nombre de la canción o URL de un video de YouTube/YT Music')
      .setRequired(true)
      .setAutocomplete(true)
  )
  .addBooleanOption(option =>
    option
      .setName('next')
      .setDescription('Reproducir como siguiente (insertar después de la actual)')
      .setRequired(false)
  );

async function autocomplete(interaction: AutocompleteInteraction): Promise<void> {
  const focused = interaction.options.getFocused(true);
  if (focused.name !== 'query') return;

  const query = focused.value.trim();
  if (query.length < 2) return;

  try {
    const tracks = await deps.musicService.search(sanitizeSearchQuery(query), interaction.user.id, 5);

    const choices = tracks.slice(0, 25).map(track => ({
      name: truncate(`${track.title} - ${track.author}`, 100),
      value: track.url,
    }));

    await interaction.respond(choices);
  } catch {
    await interaction.respond([]);
  }
}

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const query = interaction.options.getString('query', true);
  const playNext = interaction.options.getBoolean('next') ?? false;

  const member = interaction.member as GuildMember;
  const voiceChannel = member.voice.channel;

  if (!voiceChannel) {
    await interaction.reply({
      content: '❌ Debes estar en un canal de voz para usar este comando.',
      ephemeral: true,
    });
    return;
  }

  const permissions = voiceChannel.permissionsFor(interaction.client.user!);
  if (!permissions?.has(['Connect', 'Speak'])) {
    await interaction.reply({
      content: '❌ No tengo permisos para conectar o hablar en ese canal.',
      ephemeral: true,
    });
    return;
  }

  await interaction.deferReply();

  try {
    const guildId = interaction.guildId!;
    const state = deps.queueManager.getState(guildId);

    // Solo se anota el canal: la conexión real la hace el reproductor
    if (!state.voiceState.connected) {
      state.updateVoiceState({ channelId: voiceChannel.id });
    } else if (state.voiceState.channelId !== voiceChannel.id) {
      await interaction.editReply({
        content: '❌ Ya estoy en otro canal de voz. Únete a mi canal o usa `/stop` para que me vaya.',
      });
      return;
    }

    state.setTextChannelId(interaction.channelId);

    let track: QueueTrack | undefined;

    if (/^https?:\/\//i.test(query)) {
      if (!isYouTubeUrl(query)) {
        await interaction.editReply({ content: '❌ Solo se admiten URL de YouTube y YouTube Music.' });
        return;
      }
      track = await deps.musicService.resolveTrack(query, interaction.user.id);
    } else {
      const validation = validateSearchOptions({ query });
      if (!validation.valid) {
        await interaction.editReply({ content: `❌ ${validation.error}` });
        return;
      }
      [track] = await deps.musicService.search(sanitizeSearchQuery(query), interaction.user.id, 1);
    }

    if (!track) {
      await interaction.editReply({ content: '❌ No se encontraron resultados.' });
      return;
    }

    const added = playNext && state.queue.isPlaying
      ? state.queue.insertNext(track)
      : state.queue.addTracks(track);

    if (added === 0) {
      await interaction.editReply({ content: '❌ La cola está llena.' });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(0x1DB954)
      .setTitle(playNext ? '⏭️ Añadida como siguiente' : '✅ Añadida a la cola')
      .setDescription(`**[${track.title}](${track.url})**\n${track.author}`)
      .addFields(
        { name: '⏱️ Duración', value: formatDuration(track.duration * 1000), inline: true },
        { name: '📋 Posición', value: playNext ? 'Siguiente' : `${state.queue.length}`, inline: true },
        { name: '👤 Pedida por', value: `<@${interaction.user.id}>`, inline: true }
      )
      .setThumbnail(track.thumbnail ?? null)
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });

    if (!state.queue.isPlaying) {
      await deps.musicPlayer.play(interaction.guild!);
    }

  } catch (error) {
    console.error('[Command/play] Error:', error);
    await interaction.editReply({
      content: `❌ Error: ${error instanceof Error ? error.message : 'Error desconocido'}`,
    });
  }
}

export const playCommand: CommandModule = { data, autocomplete, execute };