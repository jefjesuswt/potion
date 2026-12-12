// Visor de evidencia en el detalle (pipeline.md 9): imagen grande, log con
// scroll, tabla TSV, panel con veredicto y lista de archivos. La URL firmada
// la da `evidence.link` (POST /attachments sirve el fichero).
import { useState, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import { Button } from "../kit/Button.tsx";
import { EvidenceGrid } from "./CardSections.tsx";
import type { Card, Evidence } from "./types.ts";
import "./board.css";

export function EvidenceSection({ card }: { card: Card }): ReactElement {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = card.evidence.find((e) => e.id === openId) ?? null;
  return (
    <section data-testid="evidence_section" className="board-evidence-section" aria-label="Evidence">
      <EvidenceGrid card={card} openId={openId} onOpen={setOpenId} />
      {open && <EvidenceViewer key={open.id} cardId={card.id} evidence={open} verdict={lastVerdict(card)} />}
    </section>
  );
}

function lastVerdict(card: Card): string | null {
  if (card.verdicts.length === 0) return null;
  const v = card.verdicts[card.verdicts.length - 1]!;
  return `${v.verdict}: ${v.reason}`;
}

function EvidenceViewer({
  cardId,
  evidence,
  verdict,
}: {
  cardId: string;
  evidence: Evidence;
  verdict: string | null;
}): ReactElement {
  const hub = useHub();
  const [url, setUrl] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function open(): Promise<void> {
    setError(null);
    try {
      const r = await hub.request<{ path: string; expiresAt: number }>("evidence.link", {
        cardId,
        evidenceId: evidence.id,
      });
      setUrl(r.path);
      if (evidence.kind === "log" || evidence.kind === "trace" || evidence.kind === "test") {
        const res = await fetch(r.path);
        setText(await res.text());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <div data-testid="evidence_viewer" className="board-evidence-viewer">
      <div className="board-evidence-viewer__head">
        <span className="board-evidence-viewer__name">{evidence.path.split("/").pop()}</span>
        <Button variant="secondary" data-testid="evidence_open" onClick={() => void open()}>
          Open
        </Button>
      </div>
      {error && (
        <p data-testid="evidence_error" role="alert">
          {error}
        </p>
      )}
      {url && (evidence.kind === "screenshot" || evidence.kind === "video") && (
        // eslint-disable-next-line jsx-a11y/alt-text
        <img data-testid="evidence_image" src={url} alt={evidence.path} className="board-evidence-image" />
      )}
      {text != null && (
        <pre data-testid="evidence_text_scroll" className="board-evidence-text">
          {text.slice(0, 20000)}
        </pre>
      )}
      {url && text == null && evidence.kind !== "screenshot" && evidence.kind !== "video" && (
        <a href={url} target="_blank" rel="noreferrer" className="kit-button kit-button--secondary board-evidence-download">
          Download
        </a>
      )}
      {verdict && (
        <p data-testid="evidence_verdict" className="board-muted">
          {verdict}
        </p>
      )}
    </div>
  );
}
