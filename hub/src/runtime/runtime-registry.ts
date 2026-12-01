import { DomainError } from "../shared/domain-error.ts";
import type { AgentRuntime } from "./agent-runtime.ts";

/** Runtimes disponibles por nombre ("claude", "opencode"…). Cada persona dice cuál usa. */
export class RuntimeRegistry {
  constructor(private readonly runtimes: Record<string, AgentRuntime>) {}

  /** Nombres de los runtimes instalados en este hub. */
  names(): string[] {
    return Object.keys(this.runtimes);
  }

  has(name: string): boolean {
    return name in this.runtimes;
  }

  /** Sin lanzar: para consultas opcionales como el uso. */
  find(name: string): AgentRuntime | undefined {
    return this.runtimes[name];
  }

  get(name: string): AgentRuntime {
    const runtime = this.runtimes[name];
    if (!runtime) {
      throw new DomainError("invalid_persona", `Runtime "${name}" is not available. Available: ${Object.keys(this.runtimes).join(", ")}.`);
    }
    return runtime;
  }
}
