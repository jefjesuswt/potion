import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HubBus } from "../hub-events.ts";
import type { Persona } from "../personas/persona.ts";
import type { AgentRuntime } from "../runtime/agent-runtime.ts";
import type { RuntimeRegistry } from "../runtime/runtime-registry.ts";
import { runOnce } from "../runtime/run-once.ts";
import type { StoredEvent } from "../store/event-repository.ts";
import type { SessionRecord } from "../store/session-repository.ts";
import { settingsFor } from "./session-service.ts";

/** Un modelo que puede poner títulos. `model` es el id exacto o un trozo de él ("free", "hydrogen"). */
export type TitleModel = { runtime: string; model: string };

/**
 * Orden de la cadena: un modelo gratis de opencode, el Gemini "hydrogen" de agy y Haiku.
 * Si un runtime no está instalado o el modelo falla, se pasa al siguiente.
 * ponytail: fija en código; a config.yaml cuando alguien quiera otra.
 */
export const DEFAULT_TITLE_MODELS: TitleModel[] = [
  { runtime: "opencode", model: "free" },
  { runtime: "agy", model: "hydrogen" },
  { runtime: "claude", model: "haiku" },
];

/** Pregunta una vez a un modelo y devuelve su texto ("" si falló). */
export type AskModel = (runtime: AgentRuntime, runtimeName: string, model: string, prompt: string) => Promise<string>;

export type SessionTitlerDeps = {
  sessions: { get(id: string): SessionRecord | null; claimAutoTitle(id: string): boolean; setTitle(id: string, title: string): void };
  runtimes: Pick<RuntimeRegistry, "find">;
  personas: { get(id: string): Persona | null | undefined };
  /** El primer mensaje del usuario en la sesión. */
  firstMessage(sessionId: string): string | undefined;
  bus: Pick<HubBus, "emit">;
  models?: TitleModel[];
  ask?: AskModel;
};

/**
 * El título de una sesión, tras su primer turno: el que le puso su runtime (Claude, opencode) si lo hay;
 * si no, uno de 3 a 5 palabras generado por la cadena [DEFAULT_TITLE_MODELS]. Solo una vez por sesión, y
 * nunca si el título lo dio quien la creó. Si todo falla, se queda el del primer mensaje.
 */
export class SessionTitler {
  private readonly busy = new Set<string>();

  constructor(private readonly d: SessionTitlerDeps) {}

  async onTurnEnd(sessionId: string): Promise<void> {
    const s = this.d.sessions.get(sessionId);
    if (!s || this.busy.has(sessionId) || !this.d.sessions.claimAutoTitle(sessionId)) return;
    this.busy.add(sessionId);
    try {
      const persona = this.d.personas.get(s.personaId);
      const title = (await this.fromRuntime(s, persona?.runtime)) ?? (await this.generate(this.d.firstMessage(sessionId)));
      if (!title) return;
      const full = `${persona?.name ?? s.title.split(" · ")[0]} · ${title}`;
      this.d.sessions.setTitle(sessionId, full);
      this.d.bus.emit("session.status", { sessionId, state: this.d.sessions.get(sessionId)?.state ?? s.state, title: full });
    } finally {
      this.busy.delete(sessionId);
    }
  }

  private async fromRuntime(s: SessionRecord, runtimeName = "claude"): Promise<string | undefined> {
    const runtime = this.d.runtimes.find(runtimeName);
    if (!runtime?.sessionTitle || !s.runtimeSessionId) return undefined;
    return cleanTitle((await runtime.sessionTitle(s.runtimeSessionId, s.projectDir).catch(() => undefined)) ?? "");
  }

  async generate(text?: string): Promise<string | undefined> {
    if (!text?.trim()) return undefined;
    const ask = this.d.ask ?? askOnce;
    for (const c of this.d.models ?? DEFAULT_TITLE_MODELS) {
      const runtime = this.d.runtimes.find(c.runtime);
      const model = runtime && (await resolveModel(runtime, c.model));
      if (!runtime || !model) continue;
      const title = cleanTitle(await ask(runtime, c.runtime, model, titlePrompt(text)).catch(() => ""));
      if (title) return title;
    }
    return undefined;
  }
}

/** El id exacto si el runtime lo lista; si no, el primero que contenga el trozo; sin lista, tal cual (alias como "haiku"). */
async function resolveModel(runtime: AgentRuntime, want: string): Promise<string | undefined> {
  if (!runtime.listModels) return want;
  const models = (await runtime.listModels().catch(() => [])).map((m) => m.value);
  return models.find((m) => m === want) ?? models.find((m) => m.toLowerCase().includes(want.toLowerCase()));
}

export function titlePrompt(text: string): string {
  return [
    "Write a title of 3 to 5 words for a chat that starts with the message below.",
    "Use the language of the message. Reply with the title only: no quotes, no final period.",
    "",
    "<message>",
    text.trim().slice(0, 2000),
    "</message>",
  ].join("\n");
}

/** La primera línea, sin comillas, "Title:", markdown ni puntuación final. undefined si no parece un título. */
export function cleanTitle(raw: string): string | undefined {
  const line = raw.split("\n").map((l) => l.trim()).find(Boolean);
  if (!line) return undefined;
  const t = line
    .replace(/^(title|título)\s*:\s*/i, "")
    .replace(/^[#*\s"'«“`]+|["'»”`*.\s:;!]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return t && t.split(" ").length <= 8 && t.length <= 60 ? t : undefined;
}

/** Un turno aislado en una carpeta vacía, sin herramientas útiles ni memoria: solo el texto. */
const askOnce: AskModel = async (runtime, runtimeName, model, prompt) => {
  const dir = mkdtempSync(join(tmpdir(), "potion-title-"));
  const persona = {
    id: "titler", name: "Titler", role: "worker", runtime: runtimeName, model, permissionMode: "default",
    tools: { allow: [], deny: [] }, maxTurns: 1, dir, memoryDir: join(dir, ".memory"), soul: "", memoryIndex: "",
  } as Persona;
  const r = await runOnce(runtime, { persona, projectDir: dir, settings: settingsFor(persona), systemPromptAppend: "", hubTools: [] }, prompt, { timeoutMs: 45_000 });
  return r.outcome === "success" ? r.text : "";
};

/** El texto del primer mensaje del usuario en un historial de eventos. */
export function firstUserText(history: StoredEvent[]): string | undefined {
  for (const e of history) if (e.event.kind === "user_message") return e.event.text;
  return undefined;
}
