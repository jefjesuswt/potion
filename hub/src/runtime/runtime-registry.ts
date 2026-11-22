import { DomainError } from "../shared/domain-error.ts";
import type { AgentRuntime } from "./agent-runtime.ts";

/** Runtimes disponibles por nombre ("claude", "opencode"…). Cada persona dice cuál usa. */
export class RuntimeRegistry {
  constructor(private readonly runtimes: Record<string, AgentRuntime>) {}

  get(name: string): AgentRuntime {
    const runtime = this.runtimes[name];
    if (!runtime) {
      throw new DomainError("invalid_persona", `Runtime "${name}" no disponible. Hay: ${Object.keys(this.runtimes).join(", ")}.`);
    }
    return runtime;
  }
}
