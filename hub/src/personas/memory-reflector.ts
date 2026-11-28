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
const COMPACT_RATIO = 0.85;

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
        parse: (raw) => parseReflectJson(raw, p.memoryIndex),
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
        ...(item.replaces?.length ? { replaces: item.replaces } : {}),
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
      const toRemove = new Set((proposal.replaces ?? []).map((l) => l.trim()).filter(Boolean));
      const base = toRemove.size > 0
        ? profile.memory
            .split(/\r?\n/)
            .filter((l) => !toRemove.has(l.trim()))
            .join("\n")
            .trim()
        : profile.memory.trim();
      const existing = new Set(base.split(/\r?\n/).map(normLine).filter(Boolean));
      const nextMemory = existing.has(normLine(proposal.line))
        ? base
        : base
          ? `${base}\n${proposal.line}`
          : proposal.line;
      if (nextMemory.length > MEMORY_MAX) {
        throw new DomainError("memory_full", `MEMORY.md is full (max ${MEMORY_MAX} chars). Clear space before approving.`);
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
  const compact = memoryIndex.length > MEMORY_MAX * COMPACT_RATIO;
  const header = [
    `Extract up to ${MAX_PROPOSALS} durable, reusable facts or user preferences worth remembering for future sessions of "${name}".`,
    "Skip temporary debugging details, greetings, or anything already in MEMORY.md. Return empty list if nothing is worth saving.",
  ];
  if (compact) {
    header.push(
      `MEMORY.md is above 85% capacity (${memoryIndex.length}/${MEMORY_MAX} chars). Also propose a compaction entry: a shorter line that merges or summarizes redundant lines in MEMORY.md, with "replaces" listing the exact existing lines from MEMORY.md to remove.`,
      'Reply ONLY with JSON: {"proposals":[{"line":"- concise fact","reason":"why useful later","replaces":["- exact old line 1","- exact old line 2"]}]} ("replaces" is optional; use it only for compaction proposals).',
    );
  } else {
    header.push('Reply ONLY with JSON: {"proposals":[{"line":"- concise fact","reason":"why useful later"}]}');
  }
  return [
    ...header,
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

export type ReflectProposal = { line: string; reason: string; replaces?: string[] };

export function parseReflectJson(raw: string, currentMemory?: string): ReflectProposal[] | undefined {
  const memLines = currentMemory !== undefined
    ? new Set(currentMemory.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))
    : null;
  for (const obj of jsonObjects(raw).reverse()) {
    try {
      const parsed = JSON.parse(obj) as { proposals?: unknown };
      if (!Array.isArray(parsed?.proposals)) continue;
      return parsed.proposals
        .flatMap((p) => {
          const item = p as { line?: unknown; reason?: unknown; replaces?: unknown };
          const line = typeof item?.line === "string" ? item.line.trim() : "";
          const reason = typeof item?.reason === "string" ? item.reason.trim() : "";
          if (!line) return [];
          const normalized = line.startsWith("-") || line.startsWith("*") ? line : `- ${line}`;
          const replaces = Array.isArray(item?.replaces)
            ? [...new Set(item.replaces.filter((r): r is string => typeof r === "string").map((r) => r.trim()).filter((r) => r.length > 0 && (memLines === null || memLines.has(r))))]
            : [];
          return [replaces.length > 0 ? { line: normalized, reason, replaces } : { line: normalized, reason }];
        })
        .slice(0, MAX_PROPOSALS);
    } catch {
      // probar siguiente bloque JSON
    }
  }
  return undefined;
}

const normLine = (line: string) => line.replace(/^\s*[-*]\s*/, "").trim().toLowerCase();
