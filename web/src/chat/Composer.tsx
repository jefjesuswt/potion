// Compositor como el de Compose (Composer.kt, contexto-del-agente.md 10–29):
// caja redondeada con el texto arriba y, debajo, «+» (y micrófono) a la
// izquierda, la pista «Kai is working · your message joins the current turn»
// y el botón redondo a la derecha: enviar (flecha) o, con el agente
// trabajando y sin texto, detener. Con texto mientras trabaja, «Queue» espera
// al final del turno. Sesión parada: el mensaje la reanuda. En la WebView
// Android el micrófono usa `bridge().dictate` (on-device); sin puente avisa
// `voice_unavailable`. El «+» sube por POST /attachments. El texto y los
// adjuntos sin enviar se guardan por chat (`draft`, composerDraft.ts).
import { useEffect, useRef, useState, type ReactElement } from "react";
import { bridge } from "../bridge/stub.ts";
import { UNAVAILABLE } from "../bridge/types.ts";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { validateAttachments, type AttachmentKind } from "./chatModel.ts";
import { AttachmentChip, AttachmentThumb } from "./AttachmentThumb.tsx";
import { applySlashSelection, commandSourceLabel, filterSlashCommands, slashPending, slashTrigger, type SlashCommand } from "./slash.ts";
import { readDraft, updateDraft, useDrafts, type DraftNotice } from "./composerDraft.ts";

export interface PendingFile {
  id: string;
  name: string;
  size: number;
  kind: AttachmentKind;
}

export type SendMode = "steer" | "queue";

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

/** Texto de ayuda del campo según el estado de la sesión (como Compose). */
export function composerPlaceholder(agentName: string, busy: boolean): string {
  return busy ? `Message ${agentName} to steer…` : `Message ${agentName}…`;
}

export function Composer({
  agentName,
  live,
  busy,
  capabilities,
  disabled = false,
  nodeSession,
  sessionId,
  draft,
  onSend,
  onInterrupt,
  onUpload,
  loadCommands,
  runtime = "claude",
}: {
  agentName: string;
  live: boolean;
  /** El agente está en un turno: la pista, «Queue» y detener. */
  busy: boolean;
  capabilities: string[];
  disabled?: boolean;
  nodeSession: boolean;
  sessionId?: string;
  /** Clave del borrador: el id de la sesión, o `new-<persona>` en un chat nuevo. */
  draft: string;
  onSend: (text: string, mode: SendMode, attachments: string[], source: "typed" | "voice") => void;
  onInterrupt: () => void;
  onUpload: (file: File) => Promise<PendingFile>;
  /** Loads the session's (or runtime's) slash commands each time the menu opens. */
  loadCommands?: () => Promise<SlashCommand[]>;
  /** Only Claude understands an inline /name mid-message (as permission to invoke that skill); others only offer commands at the start. */
  runtime?: string;
}): ReactElement {
  // El borrador vive en el store por chat (composerDraft.ts): una subida que
  // acaba con el compositor desmontado o montado otra vez llega igual.
  const d = useDrafts((st) => st.by[draft]) ?? readDraft(draft);
  const { text, files, notice } = d;
  const uploading = d.uploading > 0;
  const setText = (t: string | ((cur: string) => string)): void =>
    updateDraft(draft, (c) => ({ text: typeof t === "function" ? t(c.text) : t }));
  const setNotice = (n: DraftNotice | null): void => updateDraft(draft, () => ({ notice: n }));
  const setUploading = (on: boolean): void => updateDraft(draft, (c) => ({ uploading: Math.max(0, c.uploading + (on ? 1 : -1)) }));
  const addFiles = (more: PendingFile[]): void => updateDraft(draft, (c) => ({ files: [...c.files, ...more] }));
  const [caret, setCaret] = useState(0);
  const [available, setAvailable] = useState<SlashCommand[] | null>(null);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [usedVoice, setUsedVoice] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const loadedFor = useRef<string | null>(null);
  const loadRef = useRef(loadCommands);
  loadRef.current = loadCommands;
  const bridgeCaps = bridge().caps;
  const trigger = disabled || dismissed ? null : slashTrigger(text, caret);
  const inlineCommands = runtime === "claude";
  const filtered = trigger && available ? filterSlashCommands(available, trigger, { inline: inlineCommands }) : [];
  const menuOpen = trigger !== null && filtered.length > 0;
  const slashLoading = slashPending(trigger, available, Boolean(loadCommands));
  const canAttach = capabilities.includes("attachments");
  const off = disabled || uploading;
  const ready = (text.trim() !== "" || files.length > 0) && !off;
  const triggerActive = trigger !== null;
  const triggerStart = trigger?.start ?? -1;
  const triggerLeading = trigger?.leading ?? false;

  useEffect(() => {
    if (!triggerActive) {
      loadedFor.current = null;
      setAvailable(null);
      return;
    }
    const key = `${triggerStart}:${triggerLeading}`;
    if (loadedFor.current === key || !loadRef.current) return;
    loadedFor.current = key;
    let alive = true;
    loadRef.current()
      .then((list) => {
        if (alive) setAvailable(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (alive) setAvailable([]);
      });
    return () => {
      alive = false;
    };
  }, [triggerActive, triggerStart, triggerLeading]);

  useEffect(() => {
    setActive(0);
  }, [triggerStart, trigger?.query, triggerLeading]);

  useEffect(() => {
    const pos = pendingCaret.current;
    if (pos === null) return;
    pendingCaret.current = null;
    const el = textarea.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(pos, pos);
  }, [text]);

  const selectCommand = (cmd: SlashCommand): void => {
    if (!trigger) return;
    const next = applySlashSelection(text, trigger, cmd.name);
    pendingCaret.current = next.caret;
    loadedFor.current = null;
    setAvailable(null);
    setDismissed(false);
    setText(next.text);
    setCaret(next.caret);
  };

  const appendVoice = (spoken: string): void => {
    setText((cur) => (cur.trim() ? `${cur.trimEnd()} ${spoken}` : spoken));
    setUsedVoice(true);
  };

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
          addFiles([await onUpload(f)]);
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
    const out = composerSend(text, files, usedVoice);
    onSend(out.text, mode, out.attachments, out.source);
    updateDraft(draft, () => ({ text: "", files: [], notice: null }));
    setCaret(0);
    setUsedVoice(false);
  };

  // Android: el selector nativo sube y devuelve metadatos. Sin puente, input file.
  const openPicker = async (): Promise<void> => {
    if (!sessionId || !bridgeCaps.includes("pick_files") || !bridge().pick_files) {
      pick.current?.click();
      return;
    }
    setUploading(true);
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
      if (picked.length) addFiles(picked);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const [code, ...rest] = msg.split("|");
      if (code === "attach_limit" || code === "attach_unsupported") {
        setNotice({ testid: code, text: rest.join("|") });
      } else {
        setNotice({ testid: "attach_error_0", text: "Retry" });
      }
    } finally {
      setUploading(false);
    }
  };

  const dictate = async (): Promise<void> => {
    if (off || voiceBusy) return;
    if (voiceBridgeMode(bridgeCaps) === "stub") {
      setNotice({ testid: "voice_unavailable", text: VOICE_UNAVAILABLE });
      return;
    }
    const b = bridge();
    if (!b.dictate) return;
    setVoiceBusy(true);
    setNotice(null);
    try {
      appendVoice((await b.dictate({})).text);
    } catch (e) {
      const n = voiceErrorNotice(e instanceof Error ? e.message : String(e));
      setNotice({ testid: n.testid, text: n.text });
    } finally {
      setVoiceBusy(false);
    }
  };

  return (
    <div data-testid="composer" className="chat-composer">
      {files.length > 0 && (
        <div data-testid="composer_files" className="att-row">
          {files.map((f, n) => (
            <span key={f.id} data-testid={`composer_attachment_${n}`} className={f.kind === "image" && sessionId ? "att-tile att-tile--draft" : "att-draft-chip"}>
              {f.kind === "image" && sessionId ? (
                <AttachmentThumb sessionId={sessionId} file={f} testid={`composer_attachment_${n}_thumb`} />
              ) : (
                <AttachmentChip file={f} testid={`composer_attachment_${n}_chip`} />
              )}
              <button type="button" className="att-remove" data-testid={`composer_attachment_${n}_remove`} aria-label={`Remove ${f.name}`} onClick={() => updateDraft(draft, (c) => ({ files: c.files.filter((x) => x.id !== f.id) }))}>
                <Icon name="close" size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {menuOpen && trigger && (
        <div
          id="composer_command_suggestions"
          data-testid="command_suggestions"
          role="listbox"
          aria-label="Commands"
          className="chat-composer__suggestions"
        >
          {filtered.map((cmd, n) => (
            <button
              key={cmd.name}
              type="button"
              role="option"
              aria-selected={n === active}
              data-testid={`command_suggestion_${cmd.name}`}
              className={n === active ? "chat-composer__suggestion chat-composer__suggestion--active" : "chat-composer__suggestion"}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(n)}
              onClick={() => selectCommand(cmd)}
            >
              <span className="chat-composer__suggestion-name">/{cmd.name}</span>
              <span className="chat-composer__suggestion-desc">{cmd.description}</span>
              <span className="chat-composer__suggestion-source">{commandSourceLabel(cmd.source)}</span>
            </button>
          ))}
        </div>
      )}
      <textarea
        ref={textarea}
        data-testid="composer_text"
        className="chat-composer__text"
        value={text}
        rows={1}
        disabled={disabled}
        placeholder={composerPlaceholder(agentName, busy)}
        aria-label="Message"
        aria-autocomplete="list"
        aria-expanded={menuOpen}
        aria-controls={menuOpen ? "composer_command_suggestions" : undefined}
        onChange={(e) => {
          setText(e.target.value);
          setCaret(e.target.selectionStart ?? e.target.value.length);
          setDismissed(false);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? text.length)}
        onKeyDown={(e) => {
          if (menuOpen && trigger) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const delta = e.key === "ArrowDown" ? 1 : -1;
              setActive((cur) => (cur + delta + filtered.length) % filtered.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              selectCommand(filtered[Math.min(active, filtered.length - 1)] ?? filtered[0]!);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              loadedFor.current = null;
              setAvailable(null);
              setDismissed(true);
              return;
            }
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (slashLoading) return;
            send("steer");
          }
        }}
      />
      <div data-testid="composer_actions" className="chat-composer__actions">
        <IconButton
          label="Attach"
          testid="composer_attach"
          size={32}
          disabled={off || !canAttach || nodeSession}
          title={nodeSession ? "Attachments aren't available on remote nodes" : "Attach"}
          onClick={() => void openPicker()}
        >
          <Icon name="plus" size={20} />
        </IconButton>
        {/* Se enseña si el hub anuncia `voice`; con puente dicta, sin él avisa. */}
        {capabilities.includes("voice") && (
          <IconButton label="Microphone" testid="composer_mic" size={32} disabled={off || voiceBusy} onClick={() => void dictate()}>
            <Icon name="mic" size={18} />
          </IconButton>
        )}
        <span className="chat-composer__hint">
          {notice ? (
            <span data-testid={notice.testid} className="chat-composer__notice">
              {notice.text}
              {notice.testid === "voice_permission_denied" && (
                <button type="button" data-testid="voice_open_settings" onClick={() => void bridge().open_app_settings?.()}>
                  Open settings
                </button>
              )}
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
