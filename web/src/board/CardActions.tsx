// Acciones del detalle (CardDetail.kt + pipeline.md 8): «Move to…» con menú
// propio (Blocked pide motivo en una hoja), «Ask for review…» en Review,
// «Assign…» y «Open chat». Los menús son del kit: nada de <select> nativo.
import { useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useHub } from "../client/context.tsx";
import { Button } from "../kit/Button.tsx";
import { Icon } from "../kit/Icon.tsx";
import { Menu, MenuOption } from "../kit/Menu.tsx";
import { Sheet } from "../kit/Sheet.tsx";
import { assignable, reviewers } from "./pipeline.ts";
import { ALL_STATUSES, STATUS_LABEL, type Card, type CardStatus, type PersonaSummary } from "./types.ts";

const LOCK: Partial<Record<CardStatus, string>> = {
  verified: "Needs a PASS from another session",
  done: "Needs your confirmation",
};

const ROLE: Record<string, string> = { coordinador: "Coordinator", worker: "Worker", verificador: "Verifier", revisor: "Reviewer" };
const roleLabel = (r: string) => ROLE[r] ?? r;

export function CardActions({
  card,
  personas,
  act,
  moved,
}: {
  card: Card;
  personas: PersonaSummary[];
  act: <T>(req: Promise<T>, ok?: (c: T) => void) => Promise<void>;
  moved: (c: Card) => void;
}): ReactElement {
  const hub = useHub();
  const navigate = useNavigate();
  const [menu, setMenu] = useState<"move" | "review" | "assign" | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [reason, setReason] = useState("");
  const close = () => setMenu(null);
  const move = (to: CardStatus, extra: Record<string, string> = {}) =>
    void act(hub.request<Card>("card.move", { cardId: card.id, to, ...extra }), moved);
  const revs = reviewers(personas);
  const assignees = assignable(personas);
  return (
    <div className="board-actions" aria-label="Actions">
      <span data-menu-host="">
        <Button variant="secondary" data-testid="card_move" aria-haspopup="listbox" aria-expanded={menu === "move"} onClick={() => setMenu(menu === "move" ? null : "move")}>
          Move to…
        </Button>
        <Menu open={menu === "move"} onClose={close} label="Move to" testid="card_move_menu">
          {ALL_STATUSES.filter((s) => s !== card.status).map((s) => (
            <MenuOption
              key={s}
              label={STATUS_LABEL[s]}
              description={LOCK[s]}
              testid={`card_move_${s}`}
              onSelect={() => {
                close();
                if (s === "blocked") setBlocking(true);
                else move(s);
              }}
            />
          ))}
        </Menu>
      </span>
      {card.status === "review" && revs.length > 0 && (
        <span data-menu-host="">
          <Button variant="secondary" data-testid="ask_review_btn" aria-haspopup="listbox" onClick={() => setMenu(menu === "review" ? null : "review")}>
            Ask for review…
          </Button>
          <Menu open={menu === "review"} onClose={close} label="Ask for review" testid="review_picker">
            {revs.map((p, ix) => (
              <MenuOption
                key={p.id}
                label={`${p.name} · ${roleLabel(p.role)}`}
                testid={`review_opt_${ix}`}
                onSelect={() => void act(hub.request("card.review", { cardId: card.id, personaId: p.id }).then(close))}
              />
            ))}
          </Menu>
        </span>
      )}
      {assignees.length > 0 && (
        <span data-menu-host="">
          <Button variant="secondary" data-testid="assign_btn" aria-haspopup="listbox" onClick={() => setMenu(menu === "assign" ? null : "assign")}>
            Assign…
          </Button>
          <Menu open={menu === "assign"} onClose={close} label="Assign" testid="assign_picker">
            {assignees.map((p, ix) => {
              const has = card.assignees.includes(p.id);
              return (
                <MenuOption
                  key={p.id}
                  label={`${p.name} · ${roleLabel(p.role)}`}
                  selected={has}
                  testid={`assign_opt_${ix}`}
                  onSelect={() => {
                    const next = has ? card.assignees.filter((a) => a !== p.id) : [...card.assignees, p.id];
                    void act(hub.request<Card>("card.assign", { cardId: card.id, assignees: next }), moved);
                  }}
                />
              );
            })}
          </Menu>
        </span>
      )}
      {card.ownerSessionId && (
        <Button variant="secondary" data-testid={`arena_chat_${card.id.slice(0, 8)}`} onClick={() => navigate(`/session/${card.ownerSessionId}`)}>
          <Icon name="chat" size={16} />
          Open chat
        </Button>
      )}
      {blocking && (
        <Sheet title="Block card" onDismiss={() => setBlocking(false)} testid="block_sheet">
          <div className="board-form">
            <input
              data-testid="blocked_reason_field"
              className="kit-input board-form__field"
              placeholder="Why is it blocked?"
              aria-label="Block reason"
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <Button
              variant="primary"
              data-testid="card_move_go"
              disabled={reason.trim() === ""}
              onClick={() => {
                setBlocking(false);
                move("blocked", { reason: reason.trim() });
              }}
            >
              Block
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
