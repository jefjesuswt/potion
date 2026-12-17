// Evidencia en el detalle (pipeline.md W9): la rejilla y, al tocar un archivo,
// el visor. El archivo abierto vive en el estado del historial, así el botón
// atrás (navegador, gesto o el de la app de Android) lo cierra sin salir de la tarjeta.
import { useCallback, useEffect, useRef, type ReactElement } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { EvidenceGrid } from "./CardSections.tsx";
import { EvidenceViewer } from "./EvidenceViewer.tsx";
import type { Card } from "./types.ts";
import "./board.css";

export function EvidenceSection({ card }: { card: Card }): ReactElement {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const openId = (state as { evidence?: string } | null)?.evidence;
  const open = card.evidence.find((e) => e.id === openId);
  // Un segundo toque en ✕ antes de que el historial vuelva saldría de la tarjeta.
  const closing = useRef(false);
  useEffect(() => {
    closing.current = false;
  }, [openId]);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    navigate(-1);
  }, [navigate]);
  return (
    <section data-testid="evidence_section" className="board-evidence-section" aria-label="Evidence">
      <EvidenceGrid card={card} onOpen={(id) => navigate(pathname + search, { state: { evidence: id } })} />
      {open && <EvidenceViewer key={open.id} cardId={card.id} evidence={open} onClose={close} />}
    </section>
  );
}
