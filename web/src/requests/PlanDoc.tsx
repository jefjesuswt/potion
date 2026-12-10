// El plan como documento (plan-review.md estados 2–10/M2–M10): se abre desde la
// tarjeta o desde la fila `agent_plan_row` de la vista Agent, con el chat al
// lado. Bloques de markdown por índice (contrato con el hub), comentarios bajo
// su bloque, versiones con diff, editor crudo y decisión fija al pie.
// En escritorio el bloque sin comentarios ofrece «Comment» al pasar el ratón
// (CSS); en el móvil se toca el bloque y aparece debajo (M3).
import { useEffect, useState, type ReactElement } from "react";
import { Button } from "../kit/Button.tsx";
import { planMeta, planStatusText, PlanStatusPill } from "./PlanCard.tsx";
import { splitPlanBlocks, startsWithHeading } from "./planText.ts";
import { CommentRow, EarlierComments, PlanCompare } from "./PlanBlocks.tsx";
import type { PlanReview } from "./types.ts";

export interface PlanActions {
  loadVersion: (version: number) => Promise<string>;
  comment: (version: number, block: number, quote: string, text: string) => void;
  deleteComment: (commentId: string) => void;
  edit: (text: string) => void;
  approve: () => void;
  requestChanges: () => void;
}

type PlanMode = "read" | "compare" | "edit";

/** Contenido de la sección «Plan» de la vista Agent (`agent_plan_row`). */
export function PlanSummary({ plan, onOpen }: { plan: PlanReview | null; onOpen: () => void }): ReactElement {
  if (plan == null) return <p className="kit-requestcard--muted">No plan yet</p>;
  return (
    <button type="button" data-testid="agent_plan_row" className="kit-requestcard--summary" onClick={onOpen}>
      <span className="kit-requestcard--summary-title">{plan.title}</span>
      <span>
        <PlanStatusPill plan={plan} /> <span className="kit-requestcard--muted">{planMeta(plan)}</span>
      </span>
    </button>
  );
}

export function PlanDoc({
  plan,
  texts,
  actions,
  onBack,
  error,
}: {
  plan: PlanReview;
  /** Textos ya cargados por versión (el contenedor los pide con `plan.version`). */
  texts: Record<number, string>;
  actions: PlanActions;
  onBack: () => void;
  /** Error del hub (p. ej. `not_pending` al aprobar, estado 10): rojo en la barra. */
  error?: string | null;
}): ReactElement {
  const versions = plan.versions.map((v) => v.version);
  const latest = versions[versions.length - 1] ?? 1;
  const [shown, setShown] = useState(latest);
  const [mode, setMode] = useState<PlanMode>("read");
  const [selected, setSelected] = useState<number | null>(null);
  const [commenting, setCommenting] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [editor, setEditor] = useState("");
  // Llega una versión nueva: se muestra esa (estado 6).
  useEffect(() => {
    setShown(latest);
    setMode("read");
    setSelected(null);
    setCommenting(null);
  }, [latest]);
  const previous = versions.filter((v) => v < shown).at(-1);
  useEffect(() => {
    for (const v of [shown, previous]) {
      if (v != null && texts[v] == null) void actions.loadVersion(v).catch(() => {});
    }
  }, [plan.id, shown, previous]);
  const text = texts[shown];
  const unsent = plan.comments.filter((c) => !c.sent).length;
  const startComment = (i: number): void => {
    setCommenting(i);
    setSelected(null);
    setDraft("");
  };

  return (
    <div data-testid="plan_doc" className="kit-requestcard--doc">
      <div className="kit-requestcard--doc-head">
        <button type="button" data-testid="plan_back" className="kit-link" onClick={onBack}>
          ‹ Agent
        </button>
        <PlanStatusPill plan={plan} />
      </div>
      {text != null && !startsWithHeading(text) && <h2>{plan.title}</h2>}
      <div className="kit-requestcard--versions">
        <span className="kit-requestcard--muted">Versions</span>
        {versions.map((v) => (
          <button
            key={v}
            type="button"
            data-testid={`plan_version_${v}`}
            aria-pressed={v === shown}
            className={v === shown ? "kit-seg kit-seg--on" : "kit-seg"}
            onClick={() => {
              setShown(v);
              setSelected(null);
              setCommenting(null);
              if (mode === "edit") setMode("read");
            }}
          >
            v{v}
          </button>
        ))}
        {previous != null && (
          <button
            type="button"
            data-testid="plan_compare"
            aria-pressed={mode === "compare"}
            className={mode === "compare" ? "kit-seg kit-seg--on" : "kit-seg"}
            onClick={() => setMode(mode === "compare" ? "read" : "compare")}
          >
            Compare with v{previous}
          </button>
        )}
        {plan.status !== "approved" && (
          <button
            type="button"
            data-testid="plan_edit"
            className="kit-seg"
            onClick={() => {
              if (mode === "edit") setMode("read");
              else {
                setEditor(text ?? "");
                setMode("edit");
              }
            }}
          >
            Edit
          </button>
        )}
      </div>
      {text == null ? (
        <p className="kit-requestcard--muted">Loading the plan…</p>
      ) : mode === "compare" && previous != null ? (
        <PlanCompare plan={plan} oldText={texts[previous] ?? ""} newText={text} previous={previous} shown={shown} onDelete={actions.deleteComment} />
      ) : mode === "edit" ? (
        <div>
          <p className="kit-requestcard--muted">Your edit becomes a new version. If you approve it, the agent follows your text.</p>
          <textarea data-testid="plan_editor" className="kit-requestcard--editor" value={editor} onChange={(e) => setEditor(e.target.value)} rows={12} />
          <div className="kit-requestcard--actions">
            <Button variant="secondary" onClick={() => setMode("read")}>
              Cancel
            </Button>
            <Button variant="primary" testid="plan_edit_save" onClick={() => { if (editor.trim() !== "") { actions.edit(editor); setMode("read"); } }}>
              Save as new version
            </Button>
          </div>
        </div>
      ) : (
        <PlanBlocks plan={plan} shown={shown} text={text} selected={selected} onSelect={setSelected} onComment={startComment} onDelete={actions.deleteComment} />
      )}
      {commenting != null && text != null && mode === "read" ? (
        <div className="kit-requestcard--commentbox">
          <p className="kit-requestcard--muted">{splitPlanBlocks(text)[commenting]?.split("\n")[0]}</p>
          <textarea
            data-testid="plan_comment_field"
            className="kit-requestcard--note"
            placeholder="Comment on this block…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            autoFocus
          />
          <div className="kit-requestcard--actions">
            <Button variant="secondary" onClick={() => setCommenting(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              testid="plan_comment_send"
              onClick={() => {
                const t = draft.trim();
                if (t !== "") {
                  actions.comment(shown, commenting, splitPlanBlocks(text)[commenting] ?? "", t);
                  setCommenting(null);
                }
              }}
            >
              Comment
            </Button>
          </div>
        </div>
      ) : (
        mode !== "edit" && (
          <div className="kit-requestcard--decision">
            <p className="kit-requestcard--muted">
              {!plan.awaiting
                ? "The agent is not waiting for an answer on this plan."
                : shown !== latest
                  ? `You are reading v${shown}. Approving uses the latest version (v${latest}).`
                  : "Request changes sends each commented block, quoted, with your comment."}
            </p>
            {error && <p data-testid="plan_error" className="kit-requestcard--error">{error}</p>}
            <div className="kit-requestcard--actions">
              <Button variant="secondary" testid="plan_request_changes" disabled={!plan.awaiting} onClick={actions.requestChanges}>
                {unsent > 0 ? `Request changes (${unsent})` : "Request changes"}
              </Button>
              <Button variant="primary" testid="plan_approve" disabled={!plan.awaiting} onClick={actions.approve}>
                Approve
              </Button>
            </div>
          </div>
        )
      )}
    </div>
  );
}

function PlanBlocks({
  plan,
  shown,
  text,
  selected,
  onSelect,
  onComment,
  onDelete,
}: {
  plan: PlanReview;
  shown: number;
  text: string;
  selected: number | null;
  onSelect: (i: number | null) => void;
  onComment: (i: number) => void;
  onDelete: (id: string) => void;
}): ReactElement {
  const blocks = splitPlanBlocks(text);
  return (
    <div>
      {blocks.map((block, i) => {
        const mine = plan.comments.filter((c) => c.version === shown && c.block === i);
        const active = selected === i;
        return (
          <div key={i} className={active ? "kit-requestcard--block kit-requestcard--block-active" : "kit-requestcard--block"}>
            <div data-testid={`plan_block_${i}`} role="button" tabIndex={0} onClick={() => onSelect(active ? null : i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onSelect(active ? null : i); }}>
              <pre className="kit-requestcard--pre">{block}</pre>
            </div>
            {mine.map((c) => (
              <CommentRow key={c.id} comment={c} showQuote={false} onDelete={onDelete} />
            ))}
            {mine.length > 0 ? (
              <button type="button" data-testid={`plan_comment_add_${i}`} className="kit-link" onClick={() => onComment(i)}>
                Add comment
              </button>
            ) : (
              <button type="button" data-testid={`plan_comment_btn_${i}`} className={active ? "kit-link" : "kit-link kit-requestcard--hover-only"} onClick={() => onComment(i)}>
                Comment
              </button>
            )}
          </div>
        );
      })}
      <EarlierComments comments={plan.comments.filter((c) => c.version !== shown)} onDelete={onDelete} />
    </div>
  );
}

export function planStatusLine(p: PlanReview): string {
  return `${planStatusText(p)} · ${planMeta(p)}`;
}
