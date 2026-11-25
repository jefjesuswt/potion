import type { HubBus } from "../hub-events.ts";
import { MEMORY_MAX, type MemoryProposal, type MemoryProposalStatus } from "../protocol/index.ts";
import { askCheapModel, DEFAULT_CHEAP_MODELS, type AskModel, type CheapModel } from "../runtime/cheap-model.ts";
import type { RuntimeRegistry } from "../runtime/runtime-registry.ts";
import { DomainError } from "../shared/domain-error.ts";
import { jsonObjects } from "../shared/json-objects.ts";
import type { StoredEvent } from "../store/event-repository.ts";
import type { MemoryProposalRepository } from "../store/memory-proposal-repository.ts";
import type { SessionRecord } from "../store/session-repository.ts";
import type { PersonaRepository } from "./persona-repository.ts";

const TRANSCRIPT_MAX = 6_000;
const MAX_PROPOSALS = 3;

export type MemoryReflectorDeps = {
  store: MemoryProposalRepository;
  personas: Pick<PersonaRepository, "get" | "profile" | "save">;
  sessions: { get(id: string): SessionRecord | null };
  history(sessionId: string): StoredEvent[];
  runtimes: Pick<RuntimeRegistry, "find">;
  bus: Pick<HubBus, "emit">;
  models?: CheapModel[];
  ask?: AskModel;
  now?: () => number;
  newId?: () => string;
};

/**
 * Paso `reflect` de memoria (SPEC §5.4 y §6.1, docs/decisions/0037):
 * al cerrar una sesión de una persona con `reflect: true`, extrae hasta 3 aprendizajes nuevos
 * con un modelo ligero y los deja como propuestas pendientes para aprobar desde la app.
 */
export class MemoryReflector {
  private readonly busy = new Set<string>();
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(private readonly d: MemoryReflectorDeps) {
    this.now = d.now ?? Date.now;
    this.newId = d.newId ?? (() => crypto.randomUUID());
  }

  async onSessionStopped(sessionId: string): Promise<void> {
    const s = this.d.sessions.get(sessionId);
    if (!s || this.busy.has(sessionId) || this.d.store.hasForSession(sessionId)) return;
    const p = this.d.personas.get(s.personaId);
    if (!p?.reflect) return;
    this.busy.add(sessionId);
    try {
      await this.reflect(sessionId);
    } catch (err) {
      console.warn(`[reflect] sesión ${sessionId} falló:`, (err as Error).message);
    } finally {
      this.busy.delete(sessionId);
    }
  }

  async reflect(sessionId: string): Promise<MemoryProposal[]> {
    const s = this.d.sessions.get(sessionId);
    if (!s) throw new DomainError("not_found", `Session "${sessionId}" not found.`);
    const p = this.d.personas.get(s.personaId);
    if (!p) throw new DomainError("not_found", `Persona "${s.personaId}" not found.`);

    const lines = this.d.history(sessionId).flatMap((e) => {
      if (e.event.kind === "user_message") return [`User: ${e.event.text}`];
      if (e.event.kind === "text") return [`${p.name}: ${e.event.text}`];
      return [];
    });
    if (lines.length < 2) return [];

    const transcript = lines.join("\n").slice(-TRANSCRIPT_MAX);
    const extracted =
      (await askCheapModel(this.d.runtimes, reflectPrompt(p.name, p.memoryIndex, transcript), {
        models: this.d.models ?? DEFAULT_CHEAP_MODELS,
        ask: this.d.ask,
        parse: parseReflectJson,
      })) ?? [];

    const seen = new Set([
      ...p.memoryIndex.split("\n").map(normLine).filter(Boolean),
      ...this.d.store.list({ personaId: p.id, status: "pending" }).map((m) => normLine(m.line)),
    ]);

    const created: MemoryProposal[] = [];
    for (const item of extracted) {
      const k = normLine(item.line);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      const proposal: MemoryProposal = {
        id: this.newId(),
        personaId: p.id,
        sessionId,
        line: item.line.slice(0, 300),
        reason: item.reason.slice(0, 400),
        status: "pending",
        createdAt: this.now(),
        resolvedAt: null,
      };
      this.d.store.save(proposal);
      this.d.bus.emit("memory.proposal.changed", proposal);
      created.push(proposal);
    }
    return created;
  }

  list(filter: { personaId?: string; status?: MemoryProposalStatus } = {}): MemoryProposal[] {
    return this.d.store.list(filter);
  }

  resolve(proposalId: string, decision: "approve" | "reject"): MemoryProposal {
    const proposal = this.d.store.get(proposalId);
    if (!proposal) throw new DomainError("not_found", `Proposal "${proposalId}" not found.`);
    if (proposal.status !== "pending") throw new DomainError("not_pending", "That memory proposal is already resolved.");

    if (decision === "approve") {
      const profile = this.d.personas.profile(proposal.personaId);
      if (!profile) throw new DomainError("not_found", `Persona "${proposal.personaId}" not found.`);
      const existing = new Set(profile.memory.split("\n").map(normLine).filter(Boolean));
      const trimmed = profile.memory.trim();
      const nextMemory = existing.has(normLine(proposal.line))
        ? trimmed
        : trimmed
          ? `${trimmed}\n${proposal.line}`
          : proposal.line;
      if (nextMemory.length > MEMORY_MAX) {
        throw new DomainError("invalid", `MEMORY.md is full (max ${MEMORY_MAX} chars). Clear space before approving.`);
      }
      this.d.personas.save({ ...profile, memory: nextMemory }, false);
    }

    const updated: MemoryProposal = {
      ...proposal,
      status: decision === "approve" ? "approved" : "rejected",
      resolvedAt: this.now(),
    };
    this.d.store.save(updated);
    this.d.bus.emit("memory.proposal.changed", updated);
    return updated;
  }
}

export function reflectPrompt(name: string, memoryIndex: string, transcript: string): string {
  return [
    `Extract up to ${MAX_PROPOSALS} durable, reusable facts or user preferences worth remembering for future sessions of "${name}".`,
    "Skip temporary debugging details, greetings, or anything already in MEMORY.md. Return empty list if nothing is worth saving.",
    'Reply ONLY with JSON: {"proposals":[{"line":"- concise fact","reason":"why useful later"}]}',
    "",
    "<memory_md>",
    memoryIndex || "(empty)",
    "</memory_md>",
    "",
    "<session>",
    transcript,
    "</session>",
  ].join("\n");
}

export function parseReflectJson(raw: string): Array<{ line: string; reason: string }> | undefined {
  for (const obj of jsonObjects(raw).reverse()) {
    try {
      const parsed = JSON.parse(obj) as { proposals?: unknown };
      if (!Array.isArray(parsed?.proposals)) continue;
      return parsed.proposals
        .flatMap((p) => {
          const item = p as { line?: unknown; reason?: unknown };
          const line = typeof item?.line === "string" ? item.line.trim() : "";
          const reason = typeof item?.reason === "string" ? item.reason.trim() : "";
          return line ? [{ line: line.startsWith("-") || line.startsWith("*") ? line : `- ${line}`, reason }] : [];
        })
        .slice(0, MAX_PROPOSALS);
    } catch {
      // probar siguiente bloque JSON
    }
  }
  return undefined;
}

const normLine = (line: string) => line.replace(/^\s*[-*]\s*/, "").trim().toLowerCase();
