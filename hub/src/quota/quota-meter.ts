import type { Quota } from "../protocol/index.ts";
import type { HubBus } from "../hub-events.ts";

/**
 * Último estado conocido de la cuota de la suscripción (ventanas de 5 h y 7 días).
 * Ojo: es la utilización de toda la cuenta, no solo la de Potion (docs/decisions/0001).
 */
export class QuotaMeter {
  private latest: Quota | null = null;

  constructor(
    private readonly bus: HubBus,
    private readonly warnAt = 0.7,
  ) {}

  update(quota: Quota): void {
    const crossed = this.crossedWarning(quota);
    this.latest = quota;
    this.bus.emit("quota", quota);
    if (crossed) {
      const pct = Math.round((quota.fiveHour?.utilization ?? 0) * 100);
      this.bus.emit("notice", { level: "warning", message: `Cuota de 5 h al ${pct} %.` });
    }
  }

  current(): Quota | null {
    return this.latest;
  }

  /** Avisa solo al cruzar el umbral hacia arriba, no en cada evento. */
  private crossedWarning(next: Quota): boolean {
    const before = this.latest?.fiveHour?.utilization ?? 0;
    const after = next.fiveHour?.utilization ?? 0;
    return before < this.warnAt && after >= this.warnAt;
  }
}
