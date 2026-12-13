// Lógica pura de Knowledge y Learnings (conocimiento.md, memoria-reflect.md):
// límites de USER.md / MEMORY.md, tono de la barra de uso (aviso al pasar el
// 85 %, como knowledgeUsageTone de Compose), plegado de propuestas por
// persona con páginas de 20 y el aviso de compactación.
export const USER_MAX = 1375;
export const MEMORY_MAX = 2200;
export const WARN_RATIO = 0.85;
export const PAGE = 20;

export interface MemoryProposal {
  id: string;
  personaId: string;
  sessionId: string;
  line: string;
  reason: string;
  replaces?: string[];
  status: "pending" | "approved" | "rejected";
  createdAt: number;
  resolvedAt: number | null;
}

export type UsageTone = "info" | "warn" | "err";

export function usageTone(chars: number, max: number): UsageTone {
  if (chars > max) return "err";
  return chars / max > WARN_RATIO ? "warn" : "info";
}

export interface ProposalGroup {
  personaId: string;
  items: MemoryProposal[];
}

/** Las pendientes, plegadas por persona en orden de aparición; solo las `shown` primeras. */
export function groupPending(list: MemoryProposal[], shown: number): ProposalGroup[] {
  const groups: ProposalGroup[] = [];
  for (const p of list.filter((x) => x.status === "pending").slice(0, shown)) {
    const g = groups.find((x) => x.personaId === p.personaId);
    if (g) g.items.push(p);
    else groups.push({ personaId: p.personaId, items: [p] });
  }
  return groups;
}

export function compactionNotice(replaces: string[] | undefined): string | null {
  const n = replaces?.length ?? 0;
  if (n === 0) return null;
  return n === 1 ? "Replaces 1 line" : `Replaces ${n} lines`;
}

export function isMemoryFull(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  return code === "memory_full" || (e instanceof Error && /memory_full|MEMORY\.md is full/.test(e.message));
}
