// ===== PRUEBAS: PRESENCIA E INACTIVIDAD =====
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Presence, type Activity } from '@/services/Presence.js';

const MINUTE = 60_000;

/** Presencia con un reproductor de mentira; `say` cuenta lo que ha cambiado */
function setup({ idleTimeoutMs = 5 * MINUTE } = {}) {
  const log: string[] = [];
  const now = { inChannel: true, listeners: true, activity: 'playing' as Activity };
  /** Con `false`, el reproductor no puede pausar ni reanudar (cargando o sin voz) */
  const player = { obeys: true };
  const presence = new Presence({
    idleTimeoutMs,
    pause: () => {
      if (!player.obeys) return false;
      log.push('pause');
      now.activity = 'paused';
      return true;
    },
    resume: () => {
      if (!player.obeys) return false;
      log.push('resume');
      now.activity = 'playing';
      return true;
    },
    leave: (reason) => {
      log.push(`leave:${reason}`);
    },
  });
  const say = (change: Partial<typeof now> = {}) => {
    Object.assign(now, change);
    presence.update({ ...now });
  };
  say();
  return { presence, say, log, now, player };
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('canal sin humanos', () => {
  it('pausa al momento y sale al cabo de 1 minuto', async () => {
    const { say, log } = setup();

    say({ listeners: false });
    expect(log).toEqual(['pause']);
    await wait(MINUTE - 1);
    expect(log).toEqual(['pause']);
    await wait(1);

    expect(log).toEqual(['pause', 'leave:empty-channel']);
  });
});

describe('regreso a tiempo', () => {
  it('reanuda lo que pausó el bot y ya no sale', async () => {
    const { say, log } = setup();
    say({ listeners: false });
    await wait(MINUTE - 1);

    say({ listeners: true });
    await wait(60 * MINUTE);

    expect(log).toEqual(['pause', 'resume']);
  });

  it('una segunda ausencia tiene su minuto entero', async () => {
    const { say, log } = setup();
    say({ listeners: false });
    await wait(MINUTE / 2);
    say({ listeners: true });

    say({ listeners: false });
    await wait(MINUTE - 1);

    expect(log).toEqual(['pause', 'resume', 'pause']);
  });
});

describe('pausa manual', () => {
  it('si ya estaba en pausa al irse todos, sigue en pausa al volver', async () => {
    const { say, log } = setup();
    say({ activity: 'paused' });

    say({ listeners: false });
    say({ listeners: true });

    expect(log).toEqual([]);
  });

  it('un /pause posterior a la pausa automática la hace de la persona', () => {
    const { presence, say, log } = setup();
    say({ listeners: false });

    presence.takeOver();
    say({ listeners: true });

    expect(log).toEqual(['pause']);
  });

  it('tras un /resume, una pausa manual posterior no se toma por automática', () => {
    const { presence, say, log } = setup();
    say({ listeners: false });
    presence.takeOver();
    say({ activity: 'playing', listeners: true });
    presence.takeOver();
    say({ activity: 'paused' });

    say({ listeners: true });

    expect(log).toEqual(['pause']);
  });

  it('lo que se deja de oír al cargar otra canción ya no se reanuda como pausa propia', () => {
    const { say, log } = setup();
    say({ listeners: false });
    say({ activity: 'loading' });
    say({ activity: 'paused' });

    say({ listeners: true });

    expect(log).toEqual(['pause']);
  });
});

describe('mientras no hay nadie', () => {
  it('pausa en cuanto empieza a sonar lo que se estaba cargando, sin alargar el minuto', async () => {
    const { say, log } = setup();
    say({ activity: 'loading', listeners: false });
    await wait(MINUTE / 2);

    say({ activity: 'playing' });
    expect(log).toEqual(['pause']);
    await wait(MINUTE / 2);

    expect(log).toEqual(['pause', 'leave:empty-channel']);
  });

  it('si el reproductor no puede pausar todavía, lo intenta en el siguiente aviso', () => {
    const { say, log, player } = setup();
    player.obeys = false;
    say({ listeners: false });
    player.obeys = true;

    say();
    say({ listeners: true });

    expect(log).toEqual(['pause', 'resume']);
  });
});

describe('sin nada sonando', () => {
  it('sale a los 5 minutos', async () => {
    const { say, log } = setup();
    say({ activity: 'idle' });

    await wait(5 * MINUTE - 1);
    expect(log).toEqual([]);
    await wait(1);

    expect(log).toEqual(['leave:idle']);
  });

  it('el plazo es configurable', async () => {
    const { say, log } = setup({ idleTimeoutMs: 2_000 });
    say({ activity: 'idle' });

    await wait(2_000);

    expect(log).toEqual(['leave:idle']);
  });

  it('un aviso que no cambia nada no reinicia el plazo', async () => {
    const { say, log } = setup();
    say({ activity: 'idle' });
    await wait(4 * MINUTE);

    say();
    await wait(MINUTE);

    expect(log).toEqual(['leave:idle']);
  });

  it.each<Activity>(['loading', 'playing'])('%s no cuenta como nada sonando', async (activity) => {
    const { say, log } = setup();
    say({ activity: 'idle' });
    await wait(4 * MINUTE);

    say({ activity });
    await wait(60 * MINUTE);

    expect(log).toEqual([]);
  });
});

describe('en pausa', () => {
  it('sale a los 15 minutos aunque haya gente', async () => {
    const { say, log } = setup();
    say({ activity: 'paused' });

    await wait(15 * MINUTE - 1);
    expect(log).toEqual([]);
    await wait(1);

    expect(log).toEqual(['leave:idle']);
  });

  it('al reanudar, el plazo se olvida', async () => {
    const { say, log } = setup();
    say({ activity: 'paused' });
    await wait(14 * MINUTE);

    say({ activity: 'playing' });
    await wait(60 * MINUTE);

    expect(log).toEqual([]);
  });
});

describe('plazos simultáneos', () => {
  it('en pausa y sin nadie, gana el minuto', async () => {
    const { say, log } = setup();
    say({ activity: 'paused' });
    await wait(MINUTE);

    say({ listeners: false });
    await wait(MINUTE);

    expect(log).toEqual(['leave:empty-channel']);
  });

  it('si el de la pausa vence antes que el minuto, gana el de la pausa', async () => {
    const { say, log } = setup();
    say({ activity: 'paused' });
    await wait(15 * MINUTE - 10_000);

    say({ listeners: false });
    await wait(10_000);

    expect(log).toEqual(['leave:idle']);
  });

  it('si el de nada sonando vence antes que el minuto, gana ese', async () => {
    const { say, log } = setup();
    say({ activity: 'idle' });
    await wait(5 * MINUTE - 10_000);

    say({ listeners: false });
    await wait(10_000);

    expect(log).toEqual(['leave:idle']);
  });

  it('ir y volver no reinicia el plazo de la pausa', async () => {
    const { say, log } = setup();
    say({ activity: 'paused' });
    await wait(14 * MINUTE);

    say({ listeners: false });
    await wait(30_000);
    say({ listeners: true });
    await wait(30_000);

    expect(log).toEqual(['leave:idle']);
  });

  it('solo sale una vez y no deja temporizadores', async () => {
    const { say, log } = setup({ idleTimeoutMs: MINUTE });

    say({ activity: 'idle', listeners: false });
    await wait(60 * MINUTE);
    say();

    expect(log).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('fuera del canal y cierre', () => {
  it('sin estar en un canal no corre ningún plazo', async () => {
    const { say, log } = setup();
    say({ activity: 'idle', listeners: false });

    say({ inChannel: false });
    await wait(60 * MINUTE);

    expect(log).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cerrada, cancela los plazos y ya no decide nada', async () => {
    const { presence, say, log } = setup();
    say({ activity: 'paused', listeners: false });

    presence.close();
    say({ activity: 'playing' });
    await wait(60 * MINUTE);

    expect(log).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
