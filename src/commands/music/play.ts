// ===== COMANDO /play =====
import { SlashCommandBuilder, ChatInputCommandInteraction, AutocompleteInteraction, GuildMember, EmbedBuilder } from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import type { IMusicService } from '@/services/YTMusicService.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer, type AddResult } from '@/services/MusicPlayer.js';
import { validateSearchOptions, sanitizeSearchQuery } from '@/utils/validators.js';
import { formatTrackDuration, truncate } from '@/utils/format.js';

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
  .setDescription('Reproduce una canción o playlist de YouTube/YouTube Music')
  .addStringOption(option =>
    option
      .setName('query')
      .setDescription('Nombre de la canción o URL de un video o playlist de YouTube/YT Music')
      .setRequired(true)
      .setAutocomplete(true)
  )
  .addBooleanOption(option =>
    option
      .setName('next')
      .setDescription('Reproducir como siguiente (insertar después de la actual)')
      .setRequired(false)
  );

/** Con o sin `https://`, para no buscar como texto un enlace pegado */
const URL_QUERY = /^(https?:\/\/|((www|m|music)\.)?(youtube\.com|youtu\.be)\/)/i;

/** Sugerencias por consulta; Discord admite hasta 25 */
const SUGGESTION_LIMIT = 5;

async function autocomplete(interaction: AutocompleteInteraction): Promise<void> {
  const focused = interaction.options.getFocused(true);
  const query = focused.name === 'query' ? focused.value.trim() : '';

  // Una sola respuesta por interacción: el resultado se decide antes y se envía al final
  const choices = query.length < 2 || URL_QUERY.test(query)
    ? []
    : await suggestChoices(query, interaction.user.id);

  try {
    await interaction.respond(choices);
  } catch (error) {
    // Discord no admite una segunda respuesta ni reintentarla; con la interacción caducada no hay nada que hacer
    console.warn('[Command/play] No se pudo enviar las sugerencias:', error);
  }
}

/** Opciones válidas para Discord: nombre y valor de 1 a 100 caracteres */
async function suggestChoices(query: string, userId: string): Promise<{ name: string; value: string }[]> {
  try {
    const tracks = await deps.musicService.suggest(sanitizeSearchQuery(query), userId, SUGGESTION_LIMIT);
    return tracks
      .slice(0, 25)
      .map((track) => ({
        name: truncate(`${track.title} - ${track.author}`, 100),
        value: track.url,
      }))
      .filter(({ name, value }) => name.length >= 1 && value.length >= 1 && value.length <= 100);
  } catch {
    return [];
  }
}

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const query = interaction.options.getString('query', true).trim();
  const playNext = interaction.options.getBoolean('next') ?? false;

  // La confirmación sale antes que nada, pero solo se espera dentro de `resolve`:
  // así la petición ocupa su turno en la cola según llegó, no según conteste Discord
  const confirmed = interaction.deferReply();
  confirmed.catch(() => {}); // se atiende al esperarla
  const reject = async (content: string) => {
    await confirmed;
    await interaction.editReply({ content });
  };

  const member = interaction.member as GuildMember;
  const voiceChannel = member.voice.channel;
  if (!voiceChannel) {
    return reject('❌ Debes estar en un canal de voz para usar este comando.');
  }

  const permissions = voiceChannel.permissionsFor(interaction.client.user!);
  if (!permissions?.has(['ViewChannel', 'Connect', 'Speak'])) {
    return reject('❌ No tengo permiso para entrar o hablar en tu canal. Pide que me den «Ver canal», «Conectar» y «Hablar».');
  }

  const isUrl = URL_QUERY.test(query);
  const validation = isUrl ? { valid: true } : validateSearchOptions({ query });
  if (!validation.valid) {
    return reject(`❌ ${validation.error}`);
  }

  const guildId = interaction.guildId!;
  const state = deps.queueManager.getState(guildId);

  // Solo se anota el canal: la conexión real la hace el reproductor
  if (!state.voiceState.connected) {
    state.updateVoiceState({ channelId: voiceChannel.id });
  } else if (state.voiceState.channelId !== voiceChannel.id) {
    return reject('❌ Ya estoy en otro canal de voz. Únete a mi canal o usa `/stop` para que me vaya.');
  }

  state.setTextChannelId(interaction.channelId);

  try {
    const result = await deps.musicPlayer.add(interaction.guild!, async () => {
      await confirmed;
      if (isUrl) return deps.musicService.resolveUrl(query, interaction.user.id);
      const songs = await deps.musicService.search(sanitizeSearchQuery(query), interaction.user.id, 1);
      return songs.slice(0, 1);
    }, { next: playNext });

    if (result.status !== 'added') {
      const reasons = {
        'not-found': '❌ No se encontraron resultados.',
        full: '❌ La cola está llena.',
        cancelled: '⏹️ Se usó `/stop` mientras se buscaba; no se ha añadido.',
      };
      await interaction.editReply({ content: reasons[result.status] });
      return;
    }

    const embed = buildAddedEmbed(result, playNext, interaction.user.id);

    // Primero empieza la carga: la respuesta a Discord no debe retrasarla
    const playing = deps.musicPlayer.play(interaction.guild!);
    await interaction.editReply({ embeds: [embed] });
    await playing;

  } catch (error) {
    console.error('[Command/play] Error:', error);
    await interaction.editReply({
      content: `❌ ${error instanceof Error ? error.message : 'Error desconocido'}`,
    });
  }
}

/** Con varias canciones (playlist) muestra la primera y cuántas entraron */
function buildAddedEmbed(
  { track, position, added, total }: Extract<AddResult, { status: 'added' }>,
  playNext: boolean,
  userId: string,
): EmbedBuilder {
  let title = playNext ? '⏭️ Añadida como siguiente' : '✅ Añadida a la cola';
  let description = `**[${track.title}](${track.url})**\n${track.author}`;
  if (total > 1) {
    title = playNext ? `⏭️ ${added} canciones añadidas como siguientes` : `✅ ${added} canciones añadidas a la cola`;
    description = `Primera: ${description}`;
    if (added < total) {
      description += `\n\n⚠️ Han entrado ${added} de ${total}: el resto no cabe en la cola.`;
    }
  }

  return new EmbedBuilder()
    .setColor(0x1DB954)
    .setTitle(title)
    .setDescription(description)
    .addFields(
      { name: '⏱️ Duración', value: formatTrackDuration(track), inline: true },
      { name: '📋 Posición', value: position === 0 ? 'Actual' : `${position}`, inline: true },
      { name: '👤 Pedida por', value: `<@${userId}>`, inline: true }
    )
    .setThumbnail(track.thumbnail ?? null)
    .setTimestamp();
}

export const playCommand: CommandModule = { data, autocomplete, execute };