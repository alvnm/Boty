// ===== CONTROL DE ACCESO POR CANAL DE VOZ (COMÚN A LOS COMANDOS QUE ACTÚAN) =====
import { ChatInputCommandInteraction, GuildMember, MessageFlags } from 'discord.js';
import type { QueueManager } from '@/services/QueueManager.js';
import type { MusicPlayer } from '@/services/MusicPlayer.js';

export interface BotVoiceInfo {
  connected: boolean;
  connecting: boolean;
  channelId?: string;
}

/**
 * Canal donde está (o se está conectando) el bot. Un `channelId` que quedó de una
 * conexión fallida o cerrada no cuenta. `busy` cubre la búsqueda previa a conectar,
 * para que un /play de otro canal no mueva el destino mientras tanto.
 */
export function botChannelOf(bot: BotVoiceInfo, busy: boolean): string | undefined {
  const joining = bot.connected || bot.connecting || busy;
  return joining ? bot.channelId : undefined;
}

export type VoiceDecision = { allowed: true; bringTo?: string } | { allowed: false; message: string };

/**
 * Decide si quien usa el comando puede controlar al bot.
 * - Con el bot en un canal: solo quien esté en ese mismo canal.
 * - Sin canal: solo /play (o /resume, si hay algo que continuar) puede traerlo, al canal de quien lo pide.
 *   /stop y /clear actúan sobre una cola conservada sin traerlo.
 */
export function decideVoiceAccess({
  userChannelId,
  botChannelId,
  canBring,
  hasQueueToEdit = false,
}: {
  userChannelId: string | null;
  botChannelId?: string;
  canBring: boolean;
  /** El comando solo cambia la cola y hay cola que cambiar */
  hasQueueToEdit?: boolean;
}): VoiceDecision {
  if (!userChannelId) {
    return {
      allowed: false,
      message: botChannelId
        ? '❌ Debes estar en mi canal de voz para usar este comando.'
        : '❌ Debes estar en un canal de voz para usar este comando.',
    };
  }

  if (!botChannelId) {
    if (canBring) return { allowed: true, bringTo: userChannelId };
    if (hasQueueToEdit) return { allowed: true };
    return {
      allowed: false,
      message: '❌ No estoy en ningún canal de voz. Usa `/play` para traerme al tuyo.',
    };
  }

  if (botChannelId !== userChannelId) {
    return {
      allowed: false,
      message: '❌ Estoy en otro canal de voz. Únete a mi canal para controlar la música.',
    };
  }

  return { allowed: true };
}

export interface VoiceAccessDeps {
  queueManager: QueueManager;
  musicPlayer: MusicPlayer;
}

/**
 * Comprobación única de los comandos que actúan. Si rechaza, responde en efímero
 * y devuelve `false` sin tocar nada; si acepta y hay que traer al bot, fija su canal.
 */
export async function guardVoiceAccess(
  interaction: ChatInputCommandInteraction,
  deps: VoiceAccessDeps,
  { canBring, editsQueue = false }: { canBring: boolean; editsQueue?: boolean },
): Promise<boolean> {
  const guildId = interaction.guildId!;
  // Comprobar el acceso no crea el estado del servidor: solo se crea al traer al bot
  const state = deps.queueManager.hasState(guildId) ? deps.queueManager.getState(guildId) : undefined;
  const userChannelId = (interaction.member as GuildMember | null)?.voice?.channel?.id ?? null;

  const decision = decideVoiceAccess({
    userChannelId,
    botChannelId: botChannelOf(
      {
        connected: state?.voiceState.connected ?? false,
        connecting: state?.connecting ?? false,
        channelId: state?.voiceState.channelId,
      },
      deps.musicPlayer.isBusy(guildId),
    ),
    canBring,
    hasQueueToEdit: editsQueue && !!state && !state.queue.isEmpty,
  });

  if (!decision.allowed) {
    await interaction.reply({ content: decision.message, flags: MessageFlags.Ephemeral });
    return false;
  }

  if (decision.bringTo) deps.queueManager.getState(guildId).updateVoiceState({ channelId: decision.bringTo });
  return true;
}
