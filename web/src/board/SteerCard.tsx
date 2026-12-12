// «Message the worker» (steer-desde-la-tarjeta.md, SteerWorkerCard de
// Compose): «To Kai · goes into their current turn» + campo con enviar que hace
// session.send en modo steer al owner. El borrador es por tarjeta: al abrir
// otra, el campo amanece vacío (key en el padre).
import { useState, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import { SectionTitle } from "./CardSections.tsx";
import { PromptBox } from "./PromptBox.tsx";
import type { SessionSummary } from "./types.ts";
import "./board.css";

export function SteerCard({ target, workerName }: { target: SessionSummary; workerName: string }): ReactElement {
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
    <SectionTitle title="Message the worker" testid="steer_card">
      <p className="board-muted">To {workerName} · goes into their current turn</p>
      <PromptBox
        value={text}
        onChange={setText}
        onSend={() => void send()}
        placeholder="Message the worker"
        disabled={sending}
        fieldTestid="steer_field"
        sendTestid="steer_send_btn"
        sendLabel="Send to worker"
      />
      {notice && (
        <p data-testid={failed ? "steer_error" : "steer_sent"} role={failed ? "alert" : "status"} className={failed ? "board-error" : "board-muted"}>
          {notice}
        </p>
      )}
    </SectionTitle>
  );
}
