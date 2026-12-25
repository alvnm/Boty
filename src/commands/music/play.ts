// ===== COMANDO /play =====
import { SlashCommandBuilder, ChatInputCommandInteraction, AutocompleteInteraction, GuildMember, EmbedBuilder } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import { YTMusicService } from '@/services/YTMusicService.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer } from '@/services/MusicPlayer.js';
import { validateSearchOptions, detectSource, sanitizeSearchQuery, isValidUrl } from '@/utils/validators.js';
import { formatDuration, formatNumber, truncate } from '@/utils/format.js';

interface PlayCommandDeps {
  musicService: YTMusicService;
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

let deps!: PlayCommandDeps;

export function injectPlayDeps(d: PlayCommandDeps): void {
  deps = d;
}

const data = new SlashCommandBuilder()
  .setName('play')
  .setDescription('Reproduce una canción o playlist de YouTube/YouTube Music')
  .addStringOption(option =>
    option
      .setName('query')
      .setDescription('Nombre de la canción, URL de YouTube/YT Music/Spotify, o términos de búsqueda')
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
    const results = await deps.musicService.search({
      query: sanitizeSearchQuery(query),
      limit: 5,
      requestedBy: interaction.user.id,
    });

    const choices = results.tracks.slice(0, 25).map(track => ({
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

    // IMPORTANTE: Establecer canal de voz ANTES de reproducir
    if (!state.voiceState.connected) {
      state.updateVoiceState({ channelId: voiceChannel.id, connected: true });
      await deps.musicPlayer.play(interaction.guild!);
    } else if (state.voiceState.channelId !== voiceChannel.id) {
      await interaction.editReply({
        content: '❌ Ya estoy en otro canal de voz. Únete a mi canal o usa `/stop` para que me vaya.',
      });
      return;
    }

    state.setTextChannelId(interaction.channelId);

    let tracks: Awaited<ReturnType<typeof deps.musicService.search>>['tracks'] = [];
    let isPlaylist = false;

    if (isValidUrl(query)) {
      const source = detectSource(query);

      if (source === 'youtube' || source === 'youtube_music') {
        try {
          const result = await deps.musicService.search({
            query,
            limit: 50,
            requestedBy: interaction.user.id,
          });
          tracks = result.tracks;
          isPlaylist = !!result.playlist;
        } catch {
          const track = await deps.musicService.resolveTrack(query, interaction.user.id);
          if (track) tracks = [track];
        }
      } else if (source === 'spotify') {
        const result = await deps.musicService.search({
          query,
          limit: 50,
          requestedBy: interaction.user.id,
        });
        tracks = result.tracks;
        isPlaylist = !!result.playlist;
      } else {
        const validation = validateSearchOptions({ query, limit: 10 });
        if (!validation.valid) {
          await interaction.editReply({ content: `❌ ${validation.error}` });
          return;
        }
        const result = await deps.musicService.search({
          query: sanitizeSearchQuery(query),
          limit: 10,
          requestedBy: interaction.user.id,
        });
        tracks = result.tracks;
      }
    } else {
      const validation = validateSearchOptions({ query, limit: 10 });
      if (!validation.valid) {
        await interaction.editReply({ content: `❌ ${validation.error}` });
        return;
      }

      const result = await deps.musicService.search({
        query: sanitizeSearchQuery(query),
        limit: 10,
        requestedBy: interaction.user.id,
      });
      tracks = result.tracks;
    }

    if (tracks.length === 0) {
      await interaction.editReply({ content: '❌ No se encontraron resultados.' });
      return;
    }

    let added = 0;
    if (playNext && state.queue.isPlaying) {
      added = state.queue.insertNext(tracks);
    } else {
      added = state.queue.addTracks(tracks);
    }

    const embed = new EmbedBuilder()
      .setColor(0x1DB954)
      .setTimestamp();

    if (isPlaylist || tracks.length > 1) {
      embed
        .setTitle('📋 Playlist añadida a la cola')
        .setDescription(`**${tracks[0].title}** (y ${tracks.length - 1} más)`)
        .addFields(
          { name: '🎵 Pistas añadidas', value: `${added}`, inline: true },
          { name: '📋 Posición en cola', value: `${state.queue.length - added + 1}`, inline: true },
          { name: '⏱️ Duración total', value: formatDuration(tracks.reduce((a, b) => a + b.duration, 0) * 1000), inline: true }
        );
    } else {
      const track = tracks[0];
      embed
        .setTitle(playNext ? '⏭️ Añadida como siguiente' : '✅ Añadida a la cola')
        .setDescription(`**[${track.title}](${track.url})**\n${track.author}`)
        .addFields(
          { name: '⏱️ Duración', value: formatDuration(track.duration * 1000), inline: true },
          { name: '📋 Posición', value: playNext ? 'Siguiente' : `${state.queue.length}`, inline: true },
          { name: '👤 Pedida por', value: `<@${interaction.user.id}>`, inline: true }
        )
        .setThumbnail(track.thumbnail ?? null);
    }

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