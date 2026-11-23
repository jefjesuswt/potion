import type { ModelOption } from "../protocol/index.ts";

const ALL_EFFORTS: ModelOption["efforts"] = ["low", "medium", "high", "xhigh", "max"];

/** Lista de reserva hasta que una sesión de Claude informe de los modelos reales de la cuenta. */
export const FALLBACK_MODELS: ModelOption[] = [
  { value: "opus", displayName: "Opus", efforts: ALL_EFFORTS },
  { value: "sonnet", displayName: "Sonnet", efforts: ALL_EFFORTS },
  { value: "haiku", displayName: "Haiku", efforts: [] },
];

/**
 * Modelos que la app puede ofrecer en el selector, por runtime. Los de Claude los actualiza el SDK
 * (supportedModels); los de otros runtimes, su `listModels` al arrancar el hub.
 */
export class ModelCatalog {
  private readonly byRuntime = new Map<string, ModelOption[]>([["claude", FALLBACK_MODELS]]);
  /** Carga inicial de los modelos de otros runtimes; [ready] la espera. */
  loading: Promise<void> = Promise.resolve();

  async ready(): Promise<ModelOption[]> {
    await this.loading;
    return this.list();
  }

  list(): ModelOption[] {
    return [...this.byRuntime.values()].flat();
  }

  update(models: ModelOption[], runtime = "claude"): void {
    if (models.length) this.byRuntime.set(runtime, runtime === "claude" ? models : models.map((m) => ({ ...m, runtime })));
  }
}
