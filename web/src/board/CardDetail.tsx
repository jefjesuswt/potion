// Detalle de tarjeta (pipeline.md 8 + gates + archivo + steer): mover entre
// columnas (blocked pide motivo), Mark done, Archive/Unarchive con motivo,
// «Message the worker», re-run de gates, evidencia, arena (ver) y «Open chat».
// También se abre desde un enlace card: por la ruta /card/:id (chat.md 10).
import { useEffect, useState, type ReactElement } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useHub } from "../client/context.tsx";
import { Button } from "../kit/Button.tsx";
import { Chip } from "../kit/index.ts";
import { useBoard } from "../state/board.ts";
import { ArenaView } from "./ArenaView.tsx";
import { EvidenceSection } from "./Evidence.tsx";
import { GateRunCard, GateSummaryLine } from "./Gates.tsx";
import { PipelineStrip } from "./PipelineStrip.tsx";
import { canMarkDone, assignable, reviewers, steerTarget } from "./pipeline.ts";
import { ALL_STATUSES, STATUS_LABEL, type Card } from "./types.ts";
import { SteerCard } from "./SteerCard.tsx";
import "./board.css";

export function CardDetail(): ReactElement {
  const { id } = useParams();
  const hub = useHub();
  const navigate = useNavigate();
  const { cards, archived, sessions, personas, loaded, load, applyEvent } = useBoard();
  const [moveTo, setMoveTo] = useState<string>("");
  const [reason, setReason] = useState("");
  const [archiveReason, setArchiveReason] = useState("");
  const [assignOpen, setAssignOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!loaded) void load(hub);
  }, [hub, loaded, load]);

  const card = cards.find((c) => c.id === id) ?? archived.find((c) => c.id === id);
  if (!loaded) return <main data-testid="card_detail"><p>Loading…</p></main>;
  if (!card) return <main data-testid="card_detail"><p>Card not found</p></main>;

  const target = steerTarget(card, sessions);
  const isArchived = card.archivedAt != null;

  async function act<T>(req: Promise<T>, ok?: (c: T) => void): Promise<void> {
    setNotice(null);
    try {
      const c = await req;
      if (ok) ok(c as T);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  }

  function moved(c: Card): void {
    applyEvent("board.changed", c);
  }

  return (
    <main data-testid="card_detail" className="board-detail">
      <Button variant="ghost" testid="card_back" onClick={() => navigate("/board")}>
        ← Board
      </Button>
      <h1>{card.title}</h1>
      <Chip text={STATUS_LABEL[card.status] ?? card.status} tone="neutral" size="small" testid="card_status" />
      {isArchived && <span data-testid="card_archived_mark">Archived</span>}
      {card.blockedReason && <p data-testid="blocked_reason">{card.blockedReason}</p>}
      <p>{card.body}</p>
      <PipelineStrip
        card={card}
        sessions={sessions}
        onOpenBuild={() => card.ownerSessionId && navigate(`/session/${card.ownerSessionId}`)}
        onOpenDetail={() => {}}
      />
      <GateSummaryLine card={card} />
      {notice && <p role="alert">{notice}</p>}

      {!isArchived && (
        <section className="board-section" aria-label="Actions">
          <label>
            Move to{" "}
            <select data-testid="card_move" className="kit-select" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
              <option value="">…</option>
              {ALL_STATUSES.filter((s) => s !== card.status).map((s) => (
                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
              ))}
            </select>
          </label>
          {moveTo === "blocked" && (
            <input
              data-testid="blocked_reason_field"
              className="kit-input"
              placeholder="Block reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
          {moveTo && (
            <Button
              variant="secondary"
              data-testid="card_move_go"
              disabled={moveTo === "blocked" && reason.trim() === ""}
              onClick={() => void act(hub.request<Card>("card.move", {
                cardId: card.id, to: moveTo, ...(moveTo === "blocked" ? { reason } : {}),
              }), moved)}
            >
              Move
            </Button>
          )}
          {canMarkDone(card) && (
            <Button variant="primary" data-testid="mark_done_btn" onClick={() => void act(hub.request<Card>("card.move", { cardId: card.id, to: "done" }), moved)}>
              Mark done
            </Button>
          )}
          {card.status === "review" && reviewers(personas).length > 0 && (
            <span>
              <Button variant="secondary" data-testid="ask_review_btn" onClick={() => setReviewOpen(!reviewOpen)}>
                Ask for review…
              </Button>
              {reviewOpen && (
                <ul data-testid="review_picker">
                  {reviewers(personas).map((p, ix) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        data-testid={`review_opt_${ix}`}
                        onClick={() => void act(hub.request("card.review", { cardId: card.id, personaId: p.id }).then(() => setReviewOpen(false)))}
                      >
                        {p.name} · {p.role}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </span>
          )}
          {assignable(personas).length > 0 && (
            <span>
              <Button variant="secondary" data-testid="assign_btn" onClick={() => setAssignOpen(!assignOpen)}>
                Assign…
              </Button>
              {assignOpen && (
                <ul data-testid="assign_picker">
                  {assignable(personas).map((p, ix) => {
                    const has = card.assignees.includes(p.id);
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          data-testid={`assign_opt_${ix}`}
                          data-assigned={has}
                          onClick={() => {
                            const next = has ? card.assignees.filter((a) => a !== p.id) : [...card.assignees, p.id];
                            void act(hub.request<Card>("card.assign", { cardId: card.id, assignees: next }), moved);
                          }}
                        >
                          {p.name} · {p.role}{has ? " ✓" : ""}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </span>
          )}
          {card.ownerSessionId && (
            <Link data-testid={`arena_chat_${card.id.slice(0, 8)}`} className="board-tile__title" to={`/session/${card.ownerSessionId}`}>
              Open chat
            </Link>
          )}
          {(card.status === "done" || card.status === "backlog") && (
            <span>
              <input
                data-testid="archive_reason_field"
                className="kit-input"
                placeholder="Reason (optional)"
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
              />
              <Button variant="danger" data-testid="archive_btn" onClick={() => void act(
                hub.request<Card>("card.archive", { cardId: card.id, ...(archiveReason ? { reason: archiveReason } : {}) }), moved,
              )}>
                Archive
              </Button>
            </span>
          )}
        </section>
      )}
      {isArchived && (
        <Button variant="secondary" data-testid="unarchive_btn" onClick={() => void act(hub.request<Card>("card.unarchive", { cardId: card.id }), moved)}>
          Unarchive
        </Button>
      )}

      {!isArchived && <GateRunCard card={card} onChanged={moved} />}
      {!isArchived && <EvidenceSection card={card} />}
      <ArenaView card={card} />
      {!isArchived && <Verdicts card={card} onChanged={moved} />}
      {target && <SteerCard key={card.id} target={target} />}
    </main>
  );
}

function Verdicts({ card, onChanged }: { card: Card; onChanged: (c: Card) => void }): ReactElement | null {
  const hub = useHub();
  if (card.verdicts.length === 0 && card.comments.length === 0) return null;
  async function rule(text: string): Promise<void> {
    const first = text.split("\n")[0]!.slice(0, 60);
    await hub.request("card.create", {
      projectDir: card.projectDir,
      title: `Rule: ${first}`,
      body: `Turn this mistake into a layer-3 check so it can't happen again. It came up on card ${card.id.slice(0, 8)} «${card.title}»:\n\n> ${text.trim()}\n`,
      feature: "",
    });
    onChanged(card);
  }
  return (
    <section className="board-section" aria-label="Agent review">
      <h3>Agent review</h3>
      {card.verdicts.map((v) => (
        <div key={v.id}>
          <p>{v.verdict}: {v.reason}</p>
          {v.verdict === "FAIL" && (
            <button type="button" data-testid="verdict_rule" onClick={() => void rule(v.reason)}>
              Turn into rule
            </button>
          )}
        </div>
      ))}
      {card.comments.map((cm) => (
        <div key={cm.id}>
          <p>{cm.text}</p>
          <button type="button" data-testid="comment_rule" onClick={() => void rule(cm.text)}>
            Turn into rule
          </button>
        </div>
      ))}
    </section>
  );
}
