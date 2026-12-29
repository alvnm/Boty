// ===== PRUEBAS: CONTROL DE ACCESO POR CANAL DE VOZ (SIN DISCORD NI RED) =====
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';
import { botChannelOf, decideVoiceAccess, guardVoiceAccess } from '@/commands/music/voiceAccess.js';
import { QueueManager } from '@/services/QueueManager.js';

const CONNECTED = { connected: true, connecting: false, channelId: 'A' };

describe('botChannelOf', () => {
  it('con el bot conectado, su canal es el de la conexión', () => {
    expect(botChannelOf(CONNECTED, false)).toBe('A');
  });

  it('mientras conecta, el canal de destino cuenta aunque aún no esté conectado', () => {
    expect(botChannelOf({ connected: false, connecting: true, channelId: 'A' }, false)).toBe('A');
  });

  it('una búsqueda previa a conectar también cuenta', () => {
    expect(botChannelOf({ connected: false, connecting: false, channelId: 'A' }, true)).toBe('A');
  });

  it('un canal que quedó de una conexión fallida o cerrada no cuenta', () => {
    expect(botChannelOf({ connected: false, connecting: false, channelId: 'A' }, false)).toBeUndefined();
  });

  it('sin canal, no hay canal', () => {
    expect(botChannelOf({ connected: false, connecting: false }, false)).toBeUndefined();
  });
});

describe('decideVoiceAccess', () => {
  it('mismo canal: permitido, sin traer al bot', () => {
    expect(decideVoiceAccess({ userChannelId: 'A', botChannelId: 'A', canBring: false })).toEqual({ allowed: true });
  });

  it('otro canal: rechazado con el motivo', () => {
    const decision = decideVoiceAccess({ userChannelId: 'B', botChannelId: 'A', canBring: true });
    expect(decision).toMatchObject({ allowed: false });
    expect((decision as { message: string }).message).toContain('otro canal de voz');
  });

  it('sin canal de quien pide: rechazado, aunque el bot esté libre', () => {
    const decision = decideVoiceAccess({ userChannelId: null, botChannelId: undefined, canBring: true });
    expect(decision).toMatchObject({ allowed: false });
    expect((decision as { message: string }).message).toContain('un canal de voz');
  });

  it('sin canal de quien pide con el bot en su canal: lo dice', () => {
    const decision = decideVoiceAccess({ userChannelId: null, botChannelId: 'A', canBring: false });
    expect((decision as { message: string }).message).toContain('mi canal de voz');
  });

  it('bot desconectado y quien pide en un canal: solo se trae si el comando puede', () => {
    expect(decideVoiceAccess({ userChannelId: 'B', botChannelId: undefined, canBring: true })).toEqual({
      allowed: true,
      bringTo: 'B',
    });

    const decision = decideVoiceAccess({ userChannelId: 'B', botChannelId: undefined, canBring: false });
    expect(decision).toMatchObject({ allowed: false });
    expect((decision as { message: string }).message).toContain('/play');
  });
});

describe('guardVoiceAccess', () => {
  let queueManager: QueueManager;
  let busy: boolean;
  let deps: Parameters<typeof guardVoiceAccess>[1];

  /** Interacción mínima: quien pide está en `channelId` (o fuera de voz si es null) */
  function interaction(channelId: string | null): ChatInputCommandInteraction {
    return {
      guildId: 'guild-1',
      member: {
        voice: {
          channel: channelId
            ? { id: channelId, joinable: true, members: new Map(), permissionsFor: () => ({ has: () => true }) }
            : null,
        },
      },
      client: { user: { id: 'bot' } },
      reply: vi.fn(async () => {}),
    } as unknown as ChatInputCommandInteraction;
  }

  beforeEach(() => {
    vi.stubEnv('DISCORD_TOKEN', 'prueba');
    vi.stubEnv('DISCORD_CLIENT_ID', '123456789012345678');
    queueManager = new QueueManager();
    busy = false;
    deps = {
      queueManager,
      musicPlayer: { isBusy: () => busy } as unknown as Parameters<typeof guardVoiceAccess>[1]['musicPlayer'],
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const bot = (update: Parameters<ReturnType<QueueManager['getState']>['updateVoiceState']>[0]) =>
    queueManager.getState('guild-1').updateVoiceState(update);

  it('mismo canal: deja pasar sin responder', async () => {
    bot({ connected: true, channelId: 'A' });
    const i = interaction('A');

    expect(await guardVoiceAccess(i, deps, { canBring: false })).toBe(true);
    expect(i.reply).not.toHaveBeenCalled();
  });

  it('otro canal: responde en efímero y no cambia el canal del bot', async () => {
    bot({ connected: true, channelId: 'A' });
    const i = interaction('B');

    expect(await guardVoiceAccess(i, deps, { canBring: true })).toBe(false);
    expect(i.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: MessageFlags.Ephemeral }));
    expect(queueManager.getState('guild-1').voiceState.channelId).toBe('A');
  });

  it('sin canal de quien pide: responde en efímero', async () => {
    bot({ connected: true, channelId: 'A' });
    const i = interaction(null);

    expect(await guardVoiceAccess(i, deps, { canBring: true })).toBe(false);
    expect(i.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: MessageFlags.Ephemeral }));
  });

  it('bot desconectado: /play (canBring) lo trae al canal de quien pide', async () => {
    const i = interaction('B');

    expect(await guardVoiceAccess(i, deps, { canBring: true })).toBe(true);
    expect(queueManager.getState('guild-1').voiceState.channelId).toBe('B');
  });

  it('bot desconectado: sin canBring no trae al bot y responde', async () => {
    const i = interaction('B');

    expect(await guardVoiceAccess(i, deps, { canBring: false })).toBe(false);
    expect(queueManager.getState('guild-1').voiceState.channelId).toBeUndefined();
    expect(i.reply).toHaveBeenCalledOnce();
  });

  it('un canal de una conexión fallida no retiene al bot: otro canal puede traerlo', async () => {
    bot({ connected: false, channelId: 'A' });

    expect(await guardVoiceAccess(interaction('B'), deps, { canBring: true })).toBe(true);
    expect(queueManager.getState('guild-1').voiceState.channelId).toBe('B');
  });

  it('mientras conecta a A, /play desde B no lo redirige y /stop desde A sigue valiendo', async () => {
    const state = queueManager.getState('guild-1');
    bot({ connected: false, channelId: 'A' });
    state.setConnecting(true);

    expect(await guardVoiceAccess(interaction('B'), deps, { canBring: true })).toBe(false);
    expect(state.voiceState.channelId).toBe('A');

    expect(await guardVoiceAccess(interaction('A'), deps, { canBring: false })).toBe(true);
  });

  it('una búsqueda en curso (pendiente de conectar) también fija el canal', async () => {
    bot({ connected: false, channelId: 'A' });
    busy = true;

    expect(await guardVoiceAccess(interaction('B'), deps, { canBring: true })).toBe(false);
  });
});
