// Compositor (contexto-del-agente.md estados 10–29): «+» y micrófono en la
// misma fila, con el mismo tamaño y espaciado. En la WebView Android el
// micrófono usa `bridge().dictate` (on-device); sin puente avisa
// `voice_unavailable`. El «+» sube por POST /attachments.
import { useEffect, useRef, useState, type ReactElement } from "react";
import { bridge } from "../bridge/stub.ts";
import { UNAVAILABLE } from "../bridge/types.ts";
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

/** El puente Android/Tauri sí dicta: usa `dictate` y manda `source: "voice"`. */
export function voiceBridgeMode(caps: readonly string[]): "bridge" | "stub" {
  return caps.includes("dictate") ? "bridge" : "stub";
}

/** Cuerpo del envío del compositor: el dictado viaja como `source: "voice"`. */
export function composerSend(
  text: string,
  files: PendingFile[],
  usedVoice: boolean,
): { text: string; source: "typed" | "voice"; attachments: string[] } {
  return {
    text: text.trim(),
    source: usedVoice ? "voice" : "typed",
    attachments: files.map((f) => f.id),
  };
}

/** Aviso del stub de voz (sin micrófono en la web ni modelo descargado). */
export const VOICE_UNAVAILABLE = "Voice input isn't available on this device";

/** Estado 11: permiso denegado con acceso a Ajustes; 15: voz no disponible. */
export function voiceErrorNotice(msg: string): { testid: string; text: string; settings: boolean } {
  const unavailable = msg === UNAVAILABLE.dictate || msg === "voice_unavailable";
  const permission = msg.includes("permission");
  return {
    testid: unavailable ? "voice_unavailable" : permission ? "voice_permission_denied" : "voice_unavailable",
    text: unavailable ? VOICE_UNAVAILABLE : permission ? "Microphone permission is needed" : msg,
    settings: permission,
  };
}

export function Composer({
  capabilities,
  disabled,
  nodeSession,
  sessionId,
  onSend,
  onUpload,
}: {
  capabilities: string[];
  disabled: boolean;
  nodeSession: boolean;
  sessionId?: string;
  onSend: (text: string, source: "typed" | "voice", attachments: string[]) => void;
  onUpload: (file: File) => Promise<PendingFile>;
}): ReactElement {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [notice, setNotice] = useState<{ testid: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [voiceState, setVoiceState] = useState<"idle" | "recording" | "transcribing">("idle");
  const [voiceSecs, setVoiceSecs] = useState(0);
  const [usedVoice, setUsedVoice] = useState(false);
  const holdActive = useRef(false);
  const captureStarted = useRef(false);
  const pick = useRef<HTMLInputElement>(null);
  const bridgeCaps = bridge().caps;
  const canAttach = capabilities.includes("attachments");
  const off = disabled || busy;
  const ready = (text.trim() !== "" || files.length > 0) && !off;
  const voiceBusy = voiceState !== "idle";

  useEffect(() => {
    if (voiceState !== "recording") return;
    const timer = setInterval(() => setVoiceSecs((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [voiceState]);

  const appendVoice = (spoken: string): void => {
    setText((cur) => (cur.trim() ? `${cur.trimEnd()} ${spoken}` : spoken));
    setUsedVoice(true);
  };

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
    const out = composerSend(text, files, usedVoice);
    onSend(out.text, out.source, out.attachments);
    setText("");
    setFiles([]);
    setNotice(null);
    setUsedVoice(false);
  };

  // Android: el selector nativo sube y devuelve metadatos. Sin puente, input file.
  const openPicker = async (): Promise<void> => {
    if (!sessionId || !bridgeCaps.includes("pick_files") || !bridge().pick_files) {
      pick.current?.click();
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const r = await bridge().pick_files!({
        sessionId,
        existingCount: files.length,
        existingBytes: files.reduce((n, f) => n + f.size, 0),
      });
      const picked = (r.files ?? []).map((f) => ({
        id: f.id,
        name: f.name,
        size: f.size,
        kind: f.kind as AttachmentKind,
      }));
      if (picked.length) setFiles((cur) => [...cur, ...picked]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const [code, ...rest] = msg.split("|");
      if (code === "attach_limit" || code === "attach_unsupported") {
        setNotice({ testid: code, text: rest.join("|") });
      } else {
        setNotice({ testid: "attach_error_0", text: "Retry" });
      }
    } finally {
      setBusy(false);
    }
  };

  const voiceError = (e: unknown): void => {
    const n = voiceErrorNotice(e instanceof Error ? e.message : String(e));
    setNotice({ testid: n.testid, text: n.text });
  };

  const doStop = async (): Promise<void> => {
    setVoiceState("transcribing");
    try {
      const r = await bridge().dictate_stop?.();
      if (r) appendVoice(r.text);
    } catch (e) {
      voiceError(e);
    } finally {
      setVoiceState("idle");
    }
  };

  const startVoice = async (): Promise<void> => {
    if (off || voiceBusy) return;
    if (voiceBridgeMode(bridgeCaps) === "stub") {
      setNotice({ testid: "voice_unavailable", text: VOICE_UNAVAILABLE });
      return;
    }
    const b = bridge();
    setNotice(null);
    if (b.dictate_start) {
      holdActive.current = true;
      captureStarted.current = false;
      setVoiceSecs(0);
      setVoiceState("recording");
      try {
        await b.dictate_start({});
        captureStarted.current = true;
        // Si soltó mientras se pedía el permiso, se para en cuanto arranca.
        if (!holdActive.current) {
          captureStarted.current = false;
          await doStop();
        }
      } catch (e) {
        holdActive.current = false;
        captureStarted.current = false;
        setVoiceState("idle");
        voiceError(e);
      }
      return;
    }
    // Puentes viejos/Tauri: dictado de un tiro.
    if (!b.dictate) return;
    setVoiceState("transcribing");
    try {
      appendVoice((await b.dictate({})).text);
    } catch (e) {
      voiceError(e);
    } finally {
      setVoiceState("idle");
    }
  };

  const stopVoice = async (): Promise<void> => {
    holdActive.current = false;
    if (!captureStarted.current) return; // el start lo parará al resolver
    captureStarted.current = false;
    await doStop();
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
          onClick={() => void openPicker()}
        >
          +
        </IconButton>
        {/* Se enseña si el hub anuncia `voice`; con puente dicta, sin él avisa. */}
        {capabilities.includes("voice") && (
          <IconButton
            label="Microphone"
            testid="composer_mic"
            size={32}
            disabled={off || voiceState === "transcribing"}
            onPointerDown={(e) => {
              e.preventDefault();
              void startVoice();
            }}
            onPointerUp={(e) => {
              e.preventDefault();
              void stopVoice();
            }}
            onPointerLeave={() => {
              if (voiceState === "recording") void stopVoice();
            }}
            onKeyDown={(e) => {
              if ((e.key === " " || e.key === "Enter") && voiceState === "idle") {
                e.preventDefault();
                void startVoice();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                void stopVoice();
              }
            }}
            onClick={() => {
              // Sin puente (navegador) el clic sigue avisando; con push-to-talk manda el pointer.
              if (voiceBridgeMode(bridgeCaps) === "stub") void startVoice();
            }}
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
      {voiceState === "recording" && (
        <span data-testid="voice_recording">Recording… {voiceSecs}s</span>
      )}
      {voiceState === "transcribing" && <span data-testid="voice_transcribing">Transcribing…</span>}
      {notice && (
        <span data-testid={notice.testid}>
          {notice.text}
          {notice.testid === "voice_permission_denied" && (
            <button type="button" data-testid="voice_open_settings" onClick={() => void bridge().open_app_settings?.()}>
              Open settings
            </button>
          )}
        </span>
      )}
      {nodeSession && <span data-testid="attach_node_unsupported">Attachments aren't available on remote nodes</span>}
    </div>
  );
}
