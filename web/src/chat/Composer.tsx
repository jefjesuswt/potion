// Compositor (contexto-del-agente.md estados 10–29): «+» y micrófono en la
// misma fila, con el mismo tamaño y espaciado. El micrófono es stub: avisa
// `voice_unavailable` y no captura nada. El «+» sube por POST /attachments.
import { useRef, useState, type ReactElement } from "react";
import { Button } from "../kit/Button.tsx";
import { Chip } from "../kit/Chip.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import {
  formatAttachmentSize,
  validateAttachments,
  type AttachmentKind,
} from "./chatModel.ts";

export interface PendingFile {
  id: string;
  name: string;
  size: number;
  kind: AttachmentKind;
}

/** El micrófono en la web es siempre stub: avisa `voice_unavailable` y no
 * captura nada (el dictado real es Fase 4; la web no dicta aunque el hub
 * anuncie `voice`). Por eso el envío siempre sale como `typed`. */
export function voiceMicMode(_capabilities: string[]): "stub" {
  return "stub";
}

/** Aviso del stub de voz (sin micrófono en la web ni modelo descargado). */
export const VOICE_UNAVAILABLE = "Voice input isn't available on this device";

export function Composer({
  capabilities,
  disabled,
  nodeSession,
  onSend,
  onUpload,
}: {
  capabilities: string[];
  disabled: boolean;
  nodeSession: boolean;
  onSend: (text: string, source: "typed" | "voice", attachments: string[]) => void;
  onUpload: (file: File) => Promise<PendingFile>;
}): ReactElement {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [notice, setNotice] = useState<{ testid: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const canAttach = capabilities.includes("attachments");
  const off = disabled || busy;
  const ready = (text.trim() !== "" || files.length > 0) && !off;

  const choose = (list: FileList | null) => {
    if (!list || off) return;
    const batch = [...list].map((f) => ({ name: f.name, mime: f.type, size: f.size }));
    const rej = validateAttachments(
      files.reduce((n, f) => n + f.size, 0),
      files.length,
      batch,
    );
    if (rej) {
      setNotice({
        testid: rej.kind === "limit" ? "attach_limit" : "attach_unsupported",
        text: rej.kind === "limit" ? rej.message : "File type not supported",
      });
      return;
    }
    setNotice(null);
    void (async () => {
      setBusy(true);
      try {
        for (const f of [...list]) {
          const up = await onUpload(f);
          setFiles((cur) => [...cur, up]);
        }
      } catch {
        setNotice({ testid: "attach_error_0", text: "Retry" });
      } finally {
        setBusy(false);
      }
    })();
  };

  const send = () => {
    if (!ready) return;
    onSend(text.trim(), "typed", files.map((f) => f.id));
    setText("");
    setFiles([]);
    setNotice(null);
  };

  return (
    <div data-testid="composer" className="chat-composer">
      <textarea
        data-testid="composer_text"
        className="chat-composer__text"
        value={text}
        disabled={off}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
        aria-label="Message"
      />
      <div data-testid="composer_actions" className="chat-composer__actions">
        <IconButton
          label="Attach"
          testid="composer_attach"
          size={32}
          disabled={off || !canAttach || nodeSession}
          title={nodeSession ? "Attachments aren't available on remote nodes" : undefined}
          onClick={() => pick.current?.click()}
        >
          +
        </IconButton>
        {/*
          * Stub: siempre avisa y nunca manda `source: voice` (la web no dicta).
          * Se enseña si el hub anuncia `voice`; sin capacidad no aparece.
          */}
        {capabilities.includes("voice") && (
          <IconButton
            label="Microphone"
            testid="composer_mic"
            size={32}
            disabled={off}
            onClick={() => setNotice({ testid: "voice_unavailable", text: VOICE_UNAVAILABLE })}
          >
            ●
          </IconButton>
        )}
        <Button variant="primary" testid="composer_send" disabled={!ready} onClick={() => send()}>
          Send
        </Button>
      </div>
      <input
        ref={pick}
        type="file"
        multiple
        hidden
        aria-hidden="true"
        onChange={(e) => {
          void choose(e.target.files);
          e.target.value = "";
        }}
      />
      {files.length > 0 && (
        <div data-testid="composer_files" className="chat-composer__files">
          {files.map((f, n) => (
            <span key={f.id} data-testid={`composer_attachment_${n}`}>
              <Chip text={`${f.name} · ${formatAttachmentSize(f.size)}`} size="small" testid={`composer_attachment_${n}_chip`} />
              <button
                type="button"
                data-testid={`composer_attachment_${n}_remove`}
                aria-label="Remove"
                onClick={() => setFiles(files.filter((x) => x.id !== f.id))}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
      {notice && <span data-testid={notice.testid}>{notice.text}</span>}
      {nodeSession && <span data-testid="attach_node_unsupported">Attachments aren't available on remote nodes</span>}
    </div>
  );
}
