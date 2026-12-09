// «Message the worker» (steer-desde-la-tarjeta.md): campo + Send que hace
// session.send en modo steer al owner. El borrador es por tarjeta: al abrir
// otra, el campo amanece vacío (key en el padre).
import { useState, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import { Button } from "../kit/Button.tsx";
import type { SessionSummary } from "./types.ts";
import "./board.css";

export function SteerCard({ target }: { target: SessionSummary }): ReactElement {
  const hub = useHub();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function send(): Promise<void> {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setNotice(null);
    setFailed(false);
    try {
      await hub.request("session.send", { sessionId: target.id, text: body, mode: "steer" });
      // El ack solo vacía si sigues en esa tarjeta y no escribiste nada más.
      setText((cur) => (cur.trim() === body ? "" : cur));
      setNotice(`Sent to ${target.title || target.id.slice(0, 8)}`);
    } catch (e) {
      setFailed(true);
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <section data-testid="steer_card" className="board-section" aria-label="Message the worker">
      <h3>Message the worker</h3>
      <div className="board-steer">
        <input
          data-testid="steer_field"
          placeholder="Message the worker"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) void send();
          }}
          aria-label="Message the worker"
        />
        <Button
          variant="primary"
          data-testid="steer_send_btn"
          disabled={text.trim() === "" || sending}
          onClick={() => void send()}
        >
          Send
        </Button>
      </div>
      {notice && (
        <p data-testid={failed ? "steer_error" : "steer_sent"} role={failed ? "alert" : "status"} className="board-muted">
          {notice}
        </p>
      )}
    </section>
  );
}
