import type { ModelOption } from "../protocol/index.ts";

const ALL_EFFORTS: ModelOption["efforts"] = ["low", "medium", "high", "xhigh", "max"];

/** Lista de reserva hasta que una sesión de Claude informe de los modelos reales de la cuenta. */
export const FALLBACK_MODELS: ModelOption[] = [
  { value: "opus", displayName: "Opus", efforts: ALL_EFFORTS },
  { value: "sonnet", displayName: "Sonnet", efforts: ALL_EFFORTS },
  { value: "haiku", displayName: "Haiku", efforts: [] },
];

/** Modelos que la app puede ofrecer en el selector. Los actualiza el runtime (supportedModels del SDK). */
export class ModelCatalog {
  private models: ModelOption[] = FALLBACK_MODELS;

  list(): ModelOption[] {
    return this.models;
  }

  update(models: ModelOption[]): void {
    if (models.length) this.models = models;
  }
}
