// ===== PRESENCIA E INACTIVIDAD: DECIDE PAUSAR, REANUDAR O SALIR =====
// No conoce Discord: recibe cómo está la sesión y pide lo que haya que hacer.

/** `loading` cubre buscar, cargar, cambiar de canción y esperar un reintento */
export type Activity = 'playing' | 'loading' | 'paused' | 'idle';

export interface PresenceSnapshot {
  /** El bot está en un canal (también durante un corte); fuera de él no corre ningún plazo */
  inChannel: boolean;
  /** Hay alguna persona en su canal */
  listeners: boolean;
  activity: Activity;
}

export interface PresenceOptions {
  /** Margen sin nada sonando */
  idleTimeoutMs: number;
  /** Devuelven `false` si ahora no se puede; se volverá a intentar en el siguiente aviso */
  pause: () => boolean;
  resume: () => boolean;
  leave: (reason: LeaveReason) => void;
}

export type LeaveReason = 'idle' | 'empty-channel';

type Deadline = 'alone' | 'idle' | 'paused';

const ALONE_TIMEOUT_MS = 60_000;
const PAUSED_TIMEOUT_MS = 15 * 60_000;

export class Presence {
  private readonly timers = new Map<Deadline, ReturnType<typeof setTimeout>>();
  /** La pausa actual la puso este módulo, así que puede quitarla */
  private pausedByBot = false;
  private closed = false;

  constructor(private readonly options: PresenceOptions) {}

  /** Avisa de cómo está la sesión. Repetir lo mismo no reinicia ningún plazo. */
  update({ inChannel, listeners, activity }: PresenceSnapshot): void {
    if (this.closed) return;
    if (!inChannel) {
      this.pausedByBot = false;
      this.clearTimers();
      return;
    }
    // La pausa propia se acaba en cuanto la sesión deja de estar en pausa, sea por lo que sea
    if (activity !== 'paused') this.pausedByBot = false;

    let current = activity;
    if (!listeners && current === 'playing' && this.options.pause()) {
      this.pausedByBot = true;
      current = 'paused';
    } else if (listeners && this.pausedByBot && this.options.resume()) {
      this.pausedByBot = false;
      current = 'playing';
    }

    this.deadline('alone', !listeners, ALONE_TIMEOUT_MS, 'empty-channel');
    this.deadline('paused', current === 'paused', PAUSED_TIMEOUT_MS, 'idle');
    this.deadline('idle', current === 'idle', this.options.idleTimeoutMs, 'idle');
  }

  /** Una persona ha usado /pause o /resume: la pausa deja de ser del bot */
  takeOver(): void {
    this.pausedByBot = false;
  }

  /** Cancela los plazos; a partir de aquí no decide nada más */
  close(): void {
    this.closed = true;
    this.clearTimers();
  }

  /** Mantiene un plazo corriendo mientras se cumpla su condición; el primero que vence gana */
  private deadline(name: Deadline, running: boolean, ms: number, reason: LeaveReason): void {
    if (!running) {
      clearTimeout(this.timers.get(name));
      this.timers.delete(name);
    } else if (!this.timers.has(name)) {
      this.timers.set(
        name,
        setTimeout(() => {
          this.close();
          this.options.leave(reason);
        }, ms),
      );
    }
  }

  private clearTimers(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}
