// Partes del documento del plan (plan-review.md): comentarios bajo su bloque,
// comentarios de otras versiones («From vN») y el diff entre versiones
// (`plan_diff`). Las usa PlanDoc.tsx.
import type { ReactElement } from "react";
import { lineCount, planDiff } from "./planText.ts";
import type { PlanComment, PlanReview } from "./types.ts";

export function CommentRow({
  comment,
  showQuote,
  onDelete,
}: {
  comment: PlanComment;
  showQuote: boolean;
  onDelete: (id: string) => void;
}): ReactElement {
  return (
    <div data-testid={`plan_comment_${comment.id}`} className="kit-requestcard--comment">
      <div className="kit-requestcard--comment-body">
        {showQuote && <p className="kit-requestcard--muted">{comment.quote}</p>}
        <p className="kit-requestcard--comment-text">{comment.text}</p>
        <p className="kit-requestcard--muted">
          {comment.sent ? "Sent to the agent" : "Not sent yet"}{" "}
          {!comment.sent && (
            <button type="button" data-testid={`plan_comment_delete_${comment.id}`} className="kit-link" onClick={() => onDelete(comment.id)}>
              Delete
            </button>
          )}
        </p>
      </div>
    </div>
  );
}

export function EarlierComments({ comments, onDelete }: { comments: PlanComment[]; onDelete: (id: string) => void }): ReactElement | null {
  const byVersion = new Map<number, PlanComment[]>();
  for (const c of comments) byVersion.set(c.version, [...(byVersion.get(c.version) ?? []), c]);
  if (byVersion.size === 0) return null;
  return (
    <>
      {[...byVersion.entries()].sort((a, b) => a[0] - b[0]).map(([v, list]) => (
        <div key={v}>
          <p className="kit-requestcard--from">From v{v}</p>
          {list.map((c) => (
            <CommentRow key={c.id} comment={c} showQuote onDelete={onDelete} />
          ))}
        </div>
      ))}
    </>
  );
}

/** Diff (`plan_diff`) entre la versión mostrada y la anterior, y los comentarios de la anterior. */
export function PlanCompare({
  plan,
  oldText,
  newText,
  previous,
  shown,
  onDelete,
}: {
  plan: PlanReview;
  oldText: string;
  newText: string;
  previous: number;
  shown: number;
  onDelete: (id: string) => void;
}): ReactElement {
  if (oldText === "" || newText === "") return <p className="kit-requestcard--muted">Loading the plan…</p>;
  const lines = planDiff(oldText, newText);
  const added = lines.filter((l) => l.kind === "added").length;
  const removed = lines.filter((l) => l.kind === "removed").length;
  return (
    <div>
      <p>
        v{previous} → v{shown}: {lineCount(added)} added, {removed} removed
      </p>
      <div data-testid="plan_diff" className="kit-requestcard--diff">
        {lines.map((l, i) => (
          <div key={i} className={`kit-requestcard--diff-${l.kind}`}>
            <span>{l.kind === "added" ? "+" : l.kind === "removed" ? "-" : " "}</span> <span>{l.text === "" ? " " : l.text}</span>
          </div>
        ))}
      </div>
      <EarlierComments comments={plan.comments.filter((c) => c.version === previous)} onDelete={onDelete} />
    </div>
  );
}
