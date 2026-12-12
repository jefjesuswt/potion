// Arena en solo lectura (arena.md: 1.4 solo ve; lanzar/promover en Fase 3).
// Si la tarjeta tiene arena, enseña intentos, juicio y ganador sin botones.
import type { ReactElement } from "react";
import { GroupCard, SectionLabel } from "./CardSections.tsx";
import type { Card } from "./types.ts";
import "./board.css";

export function ArenaView({ card }: { card: Card }): ReactElement | null {
  const arena = card.arena;
  if (!arena) return null;
  const done = arena.attempts.filter((a) => a.status === "done").length;
  return (
    <GroupCard testid="arena_section">
      <SectionLabel>
        Arena · {done}/{arena.attempts.length} done
        {arena.status === "judging" && " · judging…"}
        {arena.winnerId && ` · judge picks ${shortId(arena.winnerId)}`}
      </SectionLabel>
      {arena.error && <p className="board-muted">The judge didn&apos;t answer: {arena.error}</p>}
      <ul className="board-arena">
        {arena.attempts.map((a) => (
          <li
            key={a.id}
            data-testid={`arena_attempt_${a.id.slice(0, 8)}`}
            data-winner={arena.winnerId === a.id}
            className={arena.winnerId === a.id ? "board-arena__winner" : ""}
          >
            <span>{a.status === "working" ? "Working…" : gateLine(a.gateRun?.status)}</span>{" "}
            <span className="board-muted">
              {a.branch} · +{a.added ?? 0} −{a.removed ?? 0}
              {a.score != null ? ` · ${a.score}/10` : ""}
              {a.reason ? ` · ${a.reason}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </GroupCard>
  );
}

function gateLine(status?: string): string {
  if (status === "passed") return "Gates ✓";
  if (status === "failed") return "✕ gate";
  return "done";
}

function shortId(id: string): string {
  return id.slice(0, 8);
}
