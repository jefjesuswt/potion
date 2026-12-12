// Compositor como el de Compose (Composer.kt, contexto-del-agente.md 10–29):
// caja redondeada con el texto arriba y, debajo, «+» (y micrófono) a la
// izquierda, la pista «Kai is working · your message joins the current turn»
// y el botón redondo a la derecha: enviar (flecha) o, con el agente
// trabajando y sin texto, detener. Con texto mientras trabaja, «Queue» espera
// al final del turno. Sesión parada: el mensaje la reanuda.
import { useRef, useState, type ReactElement } from "react";
import { Chip } from "../kit/Chip.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { formatAttachmentSize, validateAttachments, type AttachmentKind } from "./chatModel.ts";

export interface PendingFile {
  id: string;
  name: string;
  size: number;
  kind: AttachmentKind;
}

export type SendMode = "steer" | "queue";

/** El micrófono en la web es siempre stub: avisa `voice_unavailable` y no
 * captura nada (el dictado real es Fase 4). Por eso el envío sale `typed`. */
export function voiceMicMode(_capabilities: string[]): "stub" {
  return "stub";
}

export const VOICE_UNAVAILABLE = "Voice input isn't available on this device";

/** Texto de ayuda del campo según el estado de la sesión (como Compose). */
export function composerPlaceholder(agentName: string, live: boolean, busy: boolean): string {
  if (!live) return "Message to resume the session…";
  return busy ? `Message ${agentName} to steer…` : `Message ${agentName}…`;
}

export function Composer({
  agentName,
  live,
  busy,
  capabilities,
  disabled = false,
  nodeSession,
  onSend,
  onInterrupt,
  onUpload,
}: {
  agentName: string;
  live: boolean;
  /** El agente está en un turno: la pista, «Queue» y detener. */
  busy: boolean;
  capabilities: string[];
  disabled?: boolean;
  nodeSession: boolean;
  onSend: (text: string, mode: SendMode, attachments: string[]) => void;
  onInterrupt: () => void;
  onUpload: (file: File) => Promise<PendingFile>;
}): ReactElement {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [notice, setNotice] = useState<{ testid: string; text: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const canAttach = capabilities.includes("attachments");
  const off = disabled || uploading;
  const ready = (text.trim() !== "" || files.length > 0) && !off;

  const choose = (list: FileList | null) => {
    if (!list || off) return;
    const batch = [...list].map((f) => ({ name: f.name, mime: f.type, size: f.size }));
    const rej = validateAttachments(files.reduce((n, f) => n + f.size, 0), files.length, batch);
    if (rej) {
      setNotice({ testid: rej.kind === "limit" ? "attach_limit" : "attach_unsupported", text: rej.kind === "limit" ? rej.message : "File type not supported" });
      return;
    }
    setNotice(null);
    void (async () => {
      setUploading(true);
      try {
        for (const f of [...list]) {
          const up = await onUpload(f);
          setFiles((cur) => [...cur, up]);
        }
      } catch {
        setNotice({ testid: "attach_error_0", text: "Upload failed. Try again." });
      } finally {
        setUploading(false);
      }
    })();
  };

  const send = (mode: SendMode) => {
    if (!ready) return;
    onSend(text.trim(), mode, files.map((f) => f.id));
    setText("");
    setFiles([]);
    setNotice(null);
  };

  return (
    <div data-testid="composer" className="chat-composer">
      {files.length > 0 && (
        <div data-testid="composer_files" className="chat-composer__files">
          {files.map((f, n) => (
            <span key={f.id} data-testid={`composer_attachment_${n}`} className="chat-composer__file">
              <Chip text={`${f.name} · ${formatAttachmentSize(f.size)}`} size="small" testid={`composer_attachment_${n}_chip`} />
              <button type="button" className="chat-composer__file-remove" data-testid={`composer_attachment_${n}_remove`} aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x.id !== f.id))}>
                <Icon name="close" size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <textarea
        data-testid="composer_text"
        className="chat-composer__text"
        value={text}
        rows={1}
        disabled={disabled}
        placeholder={composerPlaceholder(agentName, live, busy)}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send("steer");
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
          title={nodeSession ? "Attachments aren't available on remote nodes" : "Attach"}
          onClick={() => pick.current?.click()}
        >
          <Icon name="plus" size={20} />
        </IconButton>
        {capabilities.includes("voice") && (
          <IconButton label="Microphone" testid="composer_mic" size={32} disabled={off} onClick={() => setNotice({ testid: "voice_unavailable", text: VOICE_UNAVAILABLE })}>
            <Icon name="mic" size={18} />
          </IconButton>
        )}
        <span className="chat-composer__hint">
          {notice ? (
            <span data-testid={notice.testid} className="chat-composer__notice">
              {notice.text}
            </span>
          ) : nodeSession ? (
            <span data-testid="attach_node_unsupported">Attachments aren't available on remote nodes</span>
          ) : busy && live ? (
            <>
              {agentName} is working · your message <strong>joins the current turn</strong>
            </>
          ) : null}
        </span>
        {busy && ready && (
          <button type="button" className="chat-composer__queue" data-testid="composer_queue" title="Send when the turn ends" onClick={() => send("queue")}>
            Queue
          </button>
        )}
        {busy && live && !ready ? (
          <IconButton label="Stop" testid="composer_stop" size={38} fill="primary" className="chat-composer__round" disabled={disabled} onClick={onInterrupt}>
            <span className="chat-composer__stop" />
          </IconButton>
        ) : (
          <IconButton
            label={busy ? "Send now (steer)" : "Send"}
            testid="composer_send"
            size={38}
            fill={ready ? "primary" : "surface"}
            className="chat-composer__round"
            disabled={!ready}
            onClick={() => send("steer")}
          >
            <Icon name="send" size={18} />
          </IconButton>
        )}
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
    </div>
  );
}
