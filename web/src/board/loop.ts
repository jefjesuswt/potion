// Feedback loop y resúmenes de la tarjeta (puerto de FeedbackLoop.kt /
// BoardModel.kt de Compose): pasos Build · Verify · Review · Done del detalle,
// historial de intentos, línea del loop del tile, quién y hace cuánto, tono
// del estado y chips de estado con su cuenta. Sin React: lo cubre loop.test.ts.
import type { FileView } from "../kit/FileViewer.tsx";
import type { StepState } from "./pipeline.ts";
import { ALL_STATUSES, STATUS_LABEL, type Actor, type Card, type CardStatus, type Evidence, type PersonaSummary } from "./types.ts";

export type LoopStage = "Build" | "Verify" | "Review" | "Done";
export interface LoopStep {
  stage: LoopStage;
  state: StepState;
}

/** Build → Verify (evidencia) → Review (veredicto ajeno) → Done (tú): FeedbackLoop.loopSteps. */
export function loopSteps(card: Card): LoopStep[] {
  const last = card.verdicts.length > 0 ? card.verdicts[card.verdicts.length - 1]!.verdict : null;
  const reached =
    card.status === "done"
      ? 4
      : card.status === "verified" || last === "PASS"
        ? 3
        : card.evidence.length > 0
          ? 2
          : card.status === "review"
            ? 1
            : 0;
  const stages: LoopStage[] = ["Build", "Verify", "Review", "Done"];
  return stages.map((stage, i) => {
    let state: StepState;
    if (i < reached) state = "done";
    else if (i > reached) state = "todo";
    else if (stage === "Review" && last != null && last !== "PASS") state = "failed";
    else if (card.status === "blocked") state = "failed";
    else state = "current";
    return { stage, state };
  });
}

/** «You» o el nombre de la persona de la sesión (BoardModel.actorName). */
export function actorName(a: Actor | undefined, personas: PersonaSummary[]): string {
  if (!a || a.kind === "human") return "You";
  return personas.find((p) => p.id === a.personaId)?.name ?? a.personaId;
}

/** "Attempt 1: FAIL by Rex → Attempt 2: PASS by Rex" (null sin veredictos). */
export function attemptHistory(card: Card, personas: PersonaSummary[]): string | null {
  if (card.verdicts.length === 0) return null;
  return card.verdicts.map((v, i) => `Attempt ${i + 1}: ${v.verdict} by ${actorName(v.by, personas)}`).join(" → ");
}

/** Línea del loop en el tile: "no evidence", "3 evidence · waiting review", "attempt 2 · 1 FAIL". */
export function loopSummary(card: Card, personas: PersonaSummary[]): string {
  if (card.blockedReason) return card.blockedReason;
  const ev = card.evidence.length === 0 ? "no evidence" : `${card.evidence.length} evidence`;
  const last = card.verdicts.length > 0 ? card.verdicts[card.verdicts.length - 1]! : null;
  if (!last) return card.status === "review" ? `${ev} · waiting review` : ev;
  if (last.verdict === "PASS") return `${ev} · PASS by ${actorName(last.by, personas)}`;
  const fails = card.verdicts.filter((v) => v.verdict === "FAIL").length;
  return `attempt ${card.verdicts.length + 1} · ${fails} FAIL`;
}

/** "now", "5 min ago", "3 h ago", "2 d ago". */
export function ago(ts: number, now: number): string {
  const min = Math.floor(Math.max(0, now - ts) / 60_000);
  if (min < 1) return "now";
  if (min < 60) return `${min} min ago`;
  if (min < 60 * 24) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / (60 * 24))} d ago`;
}

export type Tone = "neutral" | "ok" | "info" | "warn" | "err";

/** Tono de la pastilla de estado (BoardTile.tone): verified/done ok, review info, blocked warn. */
export function statusTone(s: CardStatus): Tone {
  if (s === "verified" || s === "done") return "ok";
  if (s === "review") return "info";
  if (s === "blocked") return "warn";
  return "neutral";
}

/** Chips de estado de una vista: «All N» y cada estado con tarjetas, en orden de columna (BoardList). */
export function statusChips(cards: Card[]): Array<{ status: CardStatus | null; label: string; count: number }> {
  const out: Array<{ status: CardStatus | null; label: string; count: number }> = [{ status: null, label: "All", count: cards.length }];
  for (const s of ALL_STATUSES) {
    const n = cards.filter((c) => c.status === s).length;
    if (n > 0) out.push({ status: s, label: STATUS_LABEL[s], count: n });
  }
  return out;
}

/** Tipo de visor por extensión (BoardModel.evidenceView). */
export function evidenceIcon(path: string): "image" | "video" | "file" {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "webp", "gif", "bmp"].includes(ext)) return "image";
  if (["mp4", "webm", "mov", "mkv"].includes(ext)) return "video";
  return "file";
}

export type EvidenceView = FileView;

const TEXT_EXT = new Set(
  "txt log out md csv tsv json xml yaml yml diff patch ts tsx js jsx css kt rs py sh sql toml".split(" "),
);

/** Cómo se ve un archivo (BoardModel.kt evidenceView): manda la extensión; lo adjuntado como `log` es texto. */
export function evidenceView(e: Pick<Evidence, "path" | "kind">): EvidenceView {
  const icon = evidenceIcon(e.path);
  if (icon !== "file") return icon;
  const ext = e.path.split(".").pop()?.toLowerCase() ?? "";
  return TEXT_EXT.has(ext) || e.kind === "log" ? "text" : "other";
}
