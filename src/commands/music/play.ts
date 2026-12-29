// ===== COMANDO /play =====
import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  GuildMember,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import type { CommandModule } from '@/types/command.js';
import type { IMusicService } from '@/services/YTMusicService.js';
import { QueueManager } from '@/services/QueueManager.js';
import { MusicPlayer, type AddResult } from '@/services/MusicPlayer.js';
import { validateSearchOptions, sanitizeSearchQuery } from '@/utils/validators.js';
import { formatTrackDuration, truncate } from '@/utils/format.js';
import { guardVoiceAccess } from './voiceAccess.js';

export interface PlayCommandDeps {
  musicService: IMusicService;
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

export const playData = new SlashCommandBuilder()
  .setName('play')
  .setDescription('Reproduce una canción o playlist de YouTube/YouTube Music')
  .addStringOption((option) =>
    option
      .setName('query')
      .setDescription('Nombre de la canción o URL de un video o playlist de YouTube/YT Music')
      .setRequired(true)
      .setAutocomplete(true),
  )
  .addBooleanOption((option) =>
    option
      .setName('next')
      .setDescription('Reproducir como siguiente (insertar después de la actual)')
      .setRequired(false),
  );

/** Con o sin `https://`, para no buscar como texto un enlace pegado */
const URL_QUERY = /^(https?:\/\/|((www|m|music)\.)?(youtube\.com|youtu\.be)\/)/i;

/** Sugerencias por consulta; Discord admite hasta 25 */
const SUGGESTION_LIMIT = 5;

async function autocomplete(deps: PlayCommandDeps, interaction: AutocompleteInteraction): Promise<void> {
  const focused = interaction.options.getFocused(true);
  // Una URL nunca busca; si no lo es, se limpia y lo que queda vacío tampoco busca
  const raw = focused.name === 'query' ? focused.value.trim() : '';
  const query = URL_QUERY.test(raw) ? '' : sanitizeSearchQuery(raw);

  // Una sola respuesta por interacción: el resultado se decide antes y se envía al final
  const choices =
    query.length < 2 || URL_QUERY.test(query) ? [] : await suggestChoices(deps, query, interaction.user.id);

  try {
    await interaction.respond(choices);
  } catch (error) {
    // Discord no admite una segunda respuesta ni reintentarla; con la interacción caducada no hay nada que hacer
    console.warn('[Command/play] No se pudo enviar las sugerencias:', error);
  }
}

/** Opciones válidas para Discord: nombre y valor de 1 a 100 caracteres */
async function suggestChoices(
  deps: PlayCommandDeps,
  query: string,
  userId: string,
): Promise<{ name: string; value: string }[]> {
  try {
    const tracks = await deps.musicService.suggest(query, userId, SUGGESTION_LIMIT);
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

async function execute(deps: PlayCommandDeps, interaction: ChatInputCommandInteraction): Promise<void> {
  // Se limpia primero: lo que queda vacío (p. ej. «@@@») no es una búsqueda
  const raw = interaction.options.getString('query', true).trim();
  const playNext = interaction.options.getBoolean('next') ?? false;
  const isUrl = URL_QUERY.test(raw);

  // Los rechazos síncronos van antes de confirmar: son efímeros, y la respuesta ya es la confirmación.
  // La validación va antes del acceso: no debe poder traer al bot a un canal por nada.
  // Una URL se usa tal cual; un texto se valida en bruto y después se limpia.
  const validation = isUrl ? { valid: true } : validateSearchOptions({ query: raw });
  if (!validation.valid) {
    await interaction.reply({ content: `❌ ${validation.error}`, flags: MessageFlags.Ephemeral });
    return;
  }
  const query = isUrl ? raw : sanitizeSearchQuery(raw);
  if (query.length === 0) {
    await interaction.reply({
      content: '❌ La búsqueda no tiene texto válido. Escribe el nombre de una canción o pega un enlace de YouTube.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (!(await guardVoiceAccess(interaction, deps, { canBring: true }))) return;

  // Con acceso concedido, el autor está en un canal de voz
  const voiceChannel = (interaction.member as GuildMember).voice.channel!;
  const permissions = voiceChannel.permissionsFor(interaction.client.user!);
  if (!permissions?.has(['ViewChannel', 'Connect', 'Speak'])) {
    await interaction.reply({
      content:
        '❌ No tengo permiso para entrar o hablar en tu canal. Pide que me den «Ver canal», «Conectar» y «Hablar».',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Desde aquí la confirmación sale antes que nada, pero solo se espera dentro de `resolve`:
  // así la petición ocupa su turno en la cola según llegó, no según conteste Discord
  const confirmed = interaction.deferReply();
  confirmed.catch(() => {}); // se atiende al esperarla

  const guildId = interaction.guildId!;
  const state = deps.queueManager.getState(guildId);
  state.setTextChannelId(interaction.channelId);

  try {
    const result = await deps.musicPlayer.add(
      interaction.guild!,
      async () => {
        await confirmed;
        if (isUrl) return deps.musicService.resolveUrl(query, interaction.user.id);
        const songs = await deps.musicService.search(query, interaction.user.id, 1);
        return songs.slice(0, 1);
      },
      { next: playNext },
    );

    if (result.status !== 'added') {
      const reasons = {
        'not-found': '❌ No se encontraron resultados.',
        full: '❌ La cola está llena.',
        cancelled: '⏹️ La sesión se cerró (por ejemplo con `/stop`) mientras se buscaba; no se ha añadido.',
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
    .setColor(0x1db954)
    .setTitle(title)
    .setDescription(description)
    .addFields(
      { name: '⏱️ Duración', value: formatTrackDuration(track), inline: true },
      { name: '📋 Posición', value: position === 0 ? 'Actual' : `${position}`, inline: true },
      { name: '👤 Pedida por', value: `<@${userId}>`, inline: true },
    )
    .setThumbnail(track.thumbnail ?? null)
    .setTimestamp();
}

export function createPlayCommand(deps: PlayCommandDeps): CommandModule {
  return {
    data: playData,
    autocomplete: (interaction) => autocomplete(deps, interaction),
    execute: (interaction) => execute(deps, interaction),
  };
}
