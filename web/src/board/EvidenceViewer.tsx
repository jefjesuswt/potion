// Visor de una evidencia de la tarjeta (pipeline.md W9-W11): pide su enlace
// firmado y lo enseña en el visor de archivos del kit.
import type { ReactElement } from "react";
import { useSignedFile } from "../client/useSignedFile.ts";
import { FileViewer } from "../kit/FileViewer.tsx";
import { fileName } from "./CardSections.tsx";
import { evidenceIcon, evidenceView } from "./loop.ts";
import type { Evidence } from "./types.ts";

export function EvidenceViewer({ cardId, evidence, onClose }: { cardId: string; evidence: Evidence; onClose: () => void }): ReactElement {
  const view = evidenceView(evidence);
  const loaded = useSignedFile({ type: "evidence.link", payload: { cardId, evidenceId: evidence.id } }, view === "text");
  return <FileViewer {...loaded} name={fileName(evidence)} view={view} icon={evidenceIcon(evidence.path)} testid="evidence_viewer" onClose={onClose} />;
}
