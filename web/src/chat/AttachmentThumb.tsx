// Adjuntos de imagen como miniatura (AttachmentChips.kt): en el compositor,
// con ✕ para quitarla; en el mensaje enviado, un toque la abre a pantalla
// completa en el visor de archivos (el de la evidencia, FileViewer). Los demás
// archivos siguen como chip con icono, nombre y tamaño.
import { useState, type ReactElement } from "react";
import { FileViewer } from "../kit/FileViewer.tsx";
import { useSignedFile } from "../client/useSignedFile.ts";
import { Icon } from "../kit/Icon.tsx";
import { formatAttachmentSize } from "./chatModel.ts";
import "./attachments.css";

export interface AttachmentRef {
  id: string;
  name: string;
  size: number;
  kind: string;
}

/** La imagen recortada al cuadro; mientras carga o si falla, el icono de imagen. */
export function AttachmentThumb({ sessionId, file, testid }: { sessionId: string; file: AttachmentRef; testid: string }): ReactElement {
  const { file: f, fail } = useSignedFile({ type: "attachment.link", payload: { sessionId, attachmentId: file.id } });
  const [loaded, setLoaded] = useState(false);
  return (
    <span data-testid={testid} className="att-thumb" role="img" aria-label={file.name} data-loaded={loaded ? "true" : undefined}>
      {f.phase === "ready" && <img src={f.url} alt="" loading="lazy" decoding="async" onLoad={() => setLoaded(true)} onError={() => fail("The image couldn't be loaded.", f.url)} />}
      {!loaded && <Icon name="image" size={22} />}
    </span>
  );
}

/** Chip de un archivo que no es imagen (o sin sesión para pedir la miniatura). */
export function AttachmentChip({ file, testid }: { file: AttachmentRef; testid: string }): ReactElement {
  return (
    <span data-testid={testid} className="att-chip">
      <Icon name={file.kind === "image" ? "image" : "file"} size={20} />
      <span className="att-chip__text">
        <span className="att-chip__name">{file.name}</span>
        <span className="att-chip__size">{formatAttachmentSize(file.size)}</span>
      </span>
    </span>
  );
}

/** Adjuntos de un mensaje enviado: miniaturas que abren el visor y chips. */
export function MessageAttachments({ sessionId, files }: { sessionId: string; files: AttachmentRef[] }): ReactElement {
  const [open, setOpen] = useState<AttachmentRef | null>(null);
  return (
    <div data-testid="user_message_attachments" className="att-row att-row--sent">
      {files.map((f, n) =>
        f.kind === "image" ? (
          <button key={f.id} type="button" className="att-tile" data-testid={`message_attachment_${n}`} aria-label={`Open ${f.name}`} onClick={() => setOpen(f)}>
            <AttachmentThumb sessionId={sessionId} file={f} testid={`message_attachment_${n}_thumb`} />
          </button>
        ) : (
          <AttachmentChip key={f.id} file={f} testid={`message_attachment_${n}`} />
        ),
      )}
      {open && <AttachmentViewer key={open.id} sessionId={sessionId} file={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function AttachmentViewer({ sessionId, file, onClose }: { sessionId: string; file: AttachmentRef; onClose: () => void }): ReactElement {
  const loaded = useSignedFile({ type: "attachment.link", payload: { sessionId, attachmentId: file.id } });
  return <FileViewer {...loaded} name={file.name} view="image" icon="image" testid="attachment_viewer" onClose={onClose} />;
}
