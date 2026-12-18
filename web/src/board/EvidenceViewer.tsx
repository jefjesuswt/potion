// Visor modal de un archivo del hub (pipeline.md W9-W11; EvidenceContent.kt):
// la hoja del kit con el nombre y ✕, y dentro la imagen, el texto, el vídeo o
// la descarga, con sus estados de carga y de error. Lo usan la evidencia de una
// tarjeta y las imágenes adjuntas del chat (FileViewer).
import { useState, type ReactElement } from "react";
import { Button } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Icon } from "../kit/Icon.tsx";
import { Sheet } from "../kit/Sheet.tsx";
import { Spinner } from "../kit/Spinner.tsx";
import { fileName } from "./CardSections.tsx";
import { EvidenceImage } from "./EvidenceImage.tsx";
import { useSignedFile, type SignedFile } from "../client/useSignedFile.ts";
import { evidenceIcon, evidenceView, type EvidenceView } from "./loop.ts";
import type { Evidence } from "./types.ts";
import "./evidence.css";

/** Como Compose (MAX_TEXT_CHARS): más texto deja la página sin responder. */
const MAX_TEXT_CHARS = 200_000;

export function EvidenceViewer({ cardId, evidence, onClose }: { cardId: string; evidence: Evidence; onClose: () => void }): ReactElement {
  const view = evidenceView(evidence);
  const loaded = useSignedFile({ type: "evidence.link", payload: { cardId, evidenceId: evidence.id } }, view === "text");
  return <FileViewer {...loaded} name={fileName(evidence)} view={view} icon={evidenceIcon(evidence.path)} testid="evidence_viewer" onClose={onClose} />;
}

/** La hoja a pantalla completa con un archivo ya pedido (`useSignedFile`). */
export function FileViewer({
  name,
  view,
  icon,
  testid,
  file,
  fail,
  retry,
  onClose,
}: {
  name: string;
  view: EvidenceView;
  icon: Parameters<typeof Icon>[0]["name"];
  testid: string;
  file: SignedFile;
  fail: (message: string, url: string) => void;
  retry: () => void;
  onClose: () => void;
}): ReactElement {
  return (
    <Sheet title={name} onDismiss={onClose} testid={testid} className={`evidence-sheet evidence-sheet--${view}`} trapFocus>
      {file.phase === "loading" ? (
        <Spinner testid="evidence_loading" className="evidence-loading" />
      ) : file.phase === "failed" ? (
        <div role="alert" className="evidence-message">
          <EmptyState
            testid="evidence_error"
            title="Couldn't open this file"
            text={file.message}
            actions={
              <>
                <Button testid="evidence_retry" onClick={retry}>Try again</Button>
                {view === "video" && file.url && <Download url={file.url} name={name} variant="secondary" />}
              </>
            }
          />
        </div>
      ) : view === "image" ? (
        <EvidenceImage url={file.url} name={name} onError={() => fail("The image couldn't be loaded.", file.url)} />
      ) : view === "video" ? (
        <EvidenceVideo url={file.url} name={name} onError={() => fail("This browser couldn't play the video.", file.url)} />
      ) : view === "text" ? (
        <EvidenceText text={file.text} name={name} />
      ) : (
        <div className="evidence-message">
          <Icon name={icon} size={40} />
          <Download url={file.url} name={name} variant="primary" />
        </div>
      )}
    </Sheet>
  );
}

function EvidenceVideo({ url, name, onError }: { url: string; name: string; onError: () => void }): ReactElement {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="evidence-stage">
      {!loaded && <Spinner testid="evidence_loading" className="evidence-loading" />}
      <video
        data-testid="evidence_video"
        className="evidence-video"
        src={url}
        aria-label={name}
        controls
        playsInline
        preload="metadata"
        hidden={!loaded}
        onLoadedMetadata={() => setLoaded(true)}
        onError={onError}
      />
    </div>
  );
}

function EvidenceText({ text, name }: { text: string; name: string }): ReactElement {
  return (
    <div className="evidence-stage">
      {text.length > MAX_TEXT_CHARS && (
        <p data-testid="evidence_truncated" className="evidence-truncated">Showing the first 200,000 characters.</p>
      )}
      <pre data-testid="evidence_text_scroll" className="evidence-text" tabIndex={0} role="region" aria-label={name}>
        {text ? text.slice(0, MAX_TEXT_CHARS) : <span className="evidence-text__empty">This file is empty.</span>}
      </pre>
    </div>
  );
}

function Download({ url, name, variant }: { url: string; name: string; variant: "primary" | "secondary" }): ReactElement {
  return (
    <a data-testid="evidence_download" href={url} download={name} className={`kit-button kit-button--${variant} evidence-download`}>
      Download
    </a>
  );
}
