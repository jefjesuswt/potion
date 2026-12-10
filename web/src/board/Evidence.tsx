// Visor de evidencia en el detalle (pipeline.md 9): imagen grande, log con
// scroll, tabla TSV, panel con veredicto y lista de archivos. La URL firmada
// la da `evidence.link` (POST /attachments sirve el fichero).
import { useState, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import type { Card, Evidence } from "./types.ts";
import "./board.css";

export function EvidenceSection({ card }: { card: Card }): ReactElement | null {
  const [openId, setOpenId] = useState<string | null>(null);
  if (card.evidence.length === 0) return null;
  const open = card.evidence.find((e) => e.id === openId) ?? null;
  return (
    <section data-testid="evidence_section" className="board-section" aria-label="Evidence">
      <h3>Evidence</h3>
      <ul className="board-evidence-list">
        {card.evidence.map((e) => (
          <li key={e.id}>
            <button
              type="button"
              data-testid="ev_file_row"
              className="board-evidence-row"
              onClick={() => setOpenId(openId === e.id ? null : e.id)}
            >
              {e.path.split("/").pop()} <span className="board-muted">({e.kind})</span>
            </button>
          </li>
        ))}
      </ul>
      {open && <EvidenceViewer cardId={card.id} evidence={open} verdict={lastVerdict(card)} />}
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
      <button type="button" data-testid="evidence_open" onClick={open}>
        Abrir {evidence.path.split("/").pop()}
      </button>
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
        <p className="board-muted">
          <a href={url} target="_blank" rel="noreferrer">
            Descargar
          </a>
        </p>
      )}
      {verdict && (
        <p data-testid="evidence_verdict" className="board-muted">
          {verdict}
        </p>
      )}
    </div>
  );
}
