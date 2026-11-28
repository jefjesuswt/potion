import { z } from "zod";

export const MemoryProposalStatus = z.enum(["pending", "approved", "rejected"]);
export type MemoryProposalStatus = z.infer<typeof MemoryProposalStatus>;

/** Recuerdo propuesto por el paso reflect al cerrar una sesión (SPEC §5.4 y §14). */
export const MemoryProposal = z.object({
  id: z.string(),
  personaId: z.string(),
  sessionId: z.string(),
  line: z.string().min(1).max(300),
  reason: z.string().max(400),
  /** Líneas exactas de MEMORY.md que desaparecen al aprobar esta propuesta (compactación). */
  replaces: z.array(z.string()).optional(),
  status: MemoryProposalStatus,
  createdAt: z.number(),
  resolvedAt: z.number().nullable(),
});
export type MemoryProposal = z.infer<typeof MemoryProposal>;

export const MemoryMessages = {
  "memory.proposals.list": z.object({
    personaId: z.string().optional(),
    status: MemoryProposalStatus.optional(),
  }),
  "memory.proposal.resolve": z.object({
    proposalId: z.string().min(1),
    decision: z.enum(["approve", "reject"]),
  }),
  /** Lanza manualmente el paso reflect sobre una sesión concreta. */
  "memory.reflect": z.object({ sessionId: z.string().min(1) }),
} as const;
