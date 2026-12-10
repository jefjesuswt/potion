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

/** El micrófono dicta de verdad o es un stub con aviso (estado 15; el dictado real es Fase 4). */
export function voiceMicMode(capabilities: string[]): "live" | "stub" {
  return capabilities.includes("voice") ? "live" : "stub";
}

/** Aviso del stub de voz (sin micrófono en la web ni modelo descargado). */
export const VOICE_UNAVAILABLE_ES = "Dictado no disponible en este dispositivo";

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
  const canVoice = voiceMicMode(capabilities) === "live";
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
        text: rej.kind === "limit" ? rej.message : "Tipo de archivo no admitido",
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
        setNotice({ testid: "attach_error_0", text: "Reintentar" });
      } finally {
        setBusy(false);
      }
    })();
  };

  const send = (source: "typed" | "voice") => {
    if (!ready) return;
    onSend(text.trim(), source, files.map((f) => f.id));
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
            send("typed");
          }
        }}
        aria-label="Mensaje"
      />
      <div data-testid="composer_actions" className="chat-composer__actions">
        <IconButton
          label="Adjuntar"
          testid="composer_attach"
          size={32}
          disabled={off || !canAttach || nodeSession}
          title={nodeSession ? "Los adjuntos no están disponibles en nodos remotos" : undefined}
          onClick={() => pick.current?.click()}
        >
          +
        </IconButton>
        {canVoice ? (
          <IconButton label="Micrófono" testid="composer_mic" size={32} disabled={off} onClick={() => send("voice")}>
            ●
          </IconButton>
        ) : (
          <IconButton
            label="Micrófono"
            testid="composer_mic"
            size={32}
            disabled={off}
            onClick={() => setNotice({ testid: "voice_unavailable", text: VOICE_UNAVAILABLE_ES })}
          >
            ●
          </IconButton>
        )}
        <Button variant="primary" testid="composer_send" disabled={!ready} onClick={() => send("typed")}>
          Enviar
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
        <div data-testid="composer_files">
          {files.map((f, n) => (
            <span key={f.id} data-testid={`composer_attachment_${n}`}>
              <Chip text={`${f.name} · ${formatAttachmentSize(f.size)}`} size="small" testid={`composer_attachment_${n}_chip`} />
              <button
                type="button"
                data-testid={`composer_attachment_${n}_remove`}
                aria-label="Quitar"
                onClick={() => setFiles(files.filter((x) => x.id !== f.id))}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
      {notice && <span data-testid={notice.testid}>{notice.text}</span>}
      {nodeSession && <span data-testid="attach_node_unsupported">Los adjuntos no están disponibles en nodos remotos</span>}
    </div>
  );
}
