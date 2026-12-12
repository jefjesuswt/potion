// Revisión del agente y comentarios del detalle (CardDetail.kt): cada
// veredicto con su pastilla PASS/FAIL/BLOCKED, quién y hace cuánto, el motivo
// y «Turn into rule» en los FAIL; los comentarios con su autor y el campo
// «Add a comment» (card.comment).
import { useState, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import { Chip } from "../kit/Chip.tsx";
import { SectionTitle } from "./CardSections.tsx";
import { PromptBox } from "./PromptBox.tsx";
import { actorName, ago } from "./loop.ts";
import type { Card, PersonaSummary } from "./types.ts";

const VERDICT_TONE = { PASS: "ok", FAIL: "err", BLOCKED: "warn" } as const;

export function CardNotes({ card, personas, onChanged, now }: { card: Card; personas: PersonaSummary[]; onChanged: (c: Card) => void; now: number }): ReactElement {
  const hub = useHub();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function rule(reason: string): Promise<void> {
    const first = reason.split("\n")[0]!.slice(0, 60);
    await hub.request("card.create", {
      projectDir: card.projectDir,
      title: `Rule: ${first}`,
      body: `Turn this mistake into a layer-3 check so it can't happen again. It came up on card ${card.id.slice(0, 8)} «${card.title}»:\n\n> ${reason.trim()}\n`,
      feature: "",
    });
    onChanged(card);
  }
  async function comment(): Promise<void> {
    const body = text.trim();
    if (!body) return;
    setError(null);
    try {
      onChanged(await hub.request<Card>("card.comment", { cardId: card.id, text: body }));
      setText((cur) => (cur.trim() === body ? "" : cur));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <>
      {card.verdicts.length > 0 && (
        <SectionTitle title="Agent review" testid="agent_review">
          {card.verdicts.map((v) => (
            <div key={v.id} className="board-note" data-testid="verdict_row">
              <div className="board-note__head">
                <Chip text={v.verdict} tone={VERDICT_TONE[v.verdict]} size="small" testid="verdict_chip" />
                <span className="board-muted">
                  {actorName(v.by, personas)} · {ago(v.createdAt, now)}
                </span>
              </div>
              <p className="board-note__text">{v.reason}</p>
              {v.verdict === "FAIL" && (
                <button type="button" data-testid="verdict_rule" className="board-rule" onClick={() => void rule(v.reason)}>
                  Turn into rule
                </button>
              )}
            </div>
          ))}
        </SectionTitle>
      )}
      {card.archivedAt == null && (
        <SectionTitle title="Comments" testid="card_comments">
          {card.comments.map((cm) => (
            <div key={cm.id} className="board-note" data-testid="comment_row">
              <span className="board-muted">
                {actorName(cm.by, personas)} · {ago(cm.createdAt, now)}
              </span>
              <p className="board-note__text">{cm.text}</p>
              <button type="button" data-testid="comment_rule" className="board-rule" onClick={() => void rule(cm.text)}>
                Turn into rule
              </button>
            </div>
          ))}
          <PromptBox
            value={text}
            onChange={setText}
            onSend={() => void comment()}
            placeholder="Add a comment"
            fieldTestid="comment_field"
            sendTestid="comment_send_btn"
            sendLabel="Send comment"
          />
          {error && <p role="alert" className="board-error">{error}</p>}
        </SectionTitle>
      )}
    </>
  );
}
