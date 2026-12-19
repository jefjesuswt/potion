// Transcripción del chat como datos (TranscriptItems.kt de Compose): tus
// mensajes, el texto del agente (en streaming por `text_delta` hasta que llega
// el `text` final), las herramientas con su resultado plegado, el fin de turno
// con su coste y los errores. Lógica pura, sin React.
import type { AttachmentInfo, MessageFrom, SessionEventPayload } from "./chatTypes.ts";

export interface ToolInfo {
  name: string;
  summary: string;
  input?: unknown;
  output?: string;
  isError?: boolean;
  /** Ya llegó su `tool_result`. */
  done?: boolean;
}

export interface FeedItem {
  key: string;
  kind: "user" | "command" | "text" | "tool" | "turn_end" | "error";
  text: string;
  /** Slash command name when the user_message ran as a command. */
  command?: string;
  mode?: string;
  from?: MessageFrom;
  ts: number;
  toolUseId?: string;
  tool?: ToolInfo;
  /** Texto del agente que aún llega por `text_delta`. */
  streaming?: boolean;
  messageId?: string;
  outcome?: string;
  costUsd?: number;
  /** Adjuntos de tu mensaje (metadatos; el archivo se pide con `attachment.link`). */
  attachments?: AttachmentInfo[];
  /** Tu mensaje llegó con un turno en curso y el agente aún no lo recibió. */
  pending?: boolean;
}

/** Lo que la cola necesita y el historial no dice (ver PendingTracker). */
export interface QueueHints {
  /** El runtime mete un steer a mitad de turno (solo claude); si no, todo espera al fin del turno. */
  steerMidTurn?: boolean;
  /** Último `seq` visto con la sesión en reposo: ahí no hay turno abierto (parada sin turn_end). */
  restSeq?: number;
}

export function eventsToItems(events: SessionEventPayload[], hints: QueueHints = {}): FeedItem[] {
  const items: FeedItem[] = [];
  const byMessage = new Map<string, FeedItem>();
  const waiting = new PendingTracker(hints);
  for (const e of events) {
    const ev = e.event;
    waiting.see(ev.kind, e.seq ?? undefined);
    if (ev.kind === "text_delta") {
      const id = ev.messageId ?? "";
      const cur = byMessage.get(id);
      if (cur) cur.text += ev.delta ?? "";
      else {
        const it: FeedItem = { key: `d${id}`, kind: "text", text: ev.delta ?? "", ts: e.ts, streaming: true, messageId: id };
        byMessage.set(id, it);
        items.push(it);
      }
    } else if (ev.kind === "user_message") {
      if (ev.command) {
        items.push({ key: `u${e.seq ?? e.ts}`, kind: "command", command: ev.command, text: ev.text ?? "", mode: ev.mode, from: ev.from, ts: e.ts });
        waiting.sent(null);
      } else {
        const it: FeedItem = { key: `u${e.seq ?? e.ts}`, kind: "user", text: ev.text ?? "", mode: ev.mode, from: ev.from, ts: e.ts };
        if (ev.attachments?.length) it.attachments = ev.attachments;
        items.push(it);
        waiting.sent(ev.from ? null : it);
      }
    } else if (ev.kind === "text") {
      const id = ev.messageId ?? "";
      const cur = id ? byMessage.get(id) : undefined;
      if (cur) {
        cur.text = ev.text ?? "";
        cur.streaming = false;
      } else {
        const it: FeedItem = { key: `a${e.seq ?? e.ts}`, kind: "text", text: ev.text ?? "", ts: e.ts, messageId: id };
        if (id) byMessage.set(id, it);
        items.push(it);
      }
    } else if (ev.kind === "tool_use" || ev.kind === "tool_result") {
      // El resultado se pliega con su use por `toolUseId`, esté donde esté:
      // en paralelo el anterior inmediato puede ser otra llamada.
      if (ev.kind === "tool_result" && ev.toolUseId) {
        const owner = [...items].reverse().find((it) => it.kind === "tool" && it.toolUseId === ev.toolUseId);
        if (owner?.tool) {
          owner.tool.output = ev.output ?? ev.summary;
          owner.tool.isError = ev.isError;
          owner.tool.done = true;
          owner.text = toolSummary(owner.tool);
          continue;
        }
      }
      const result = ev.kind === "tool_result";
      const tool: ToolInfo = {
        name: ev.name ?? "",
        summary: ev.summary ?? "",
        input: ev.input,
        output: result ? ev.output ?? ev.summary : undefined,
        isError: ev.isError,
        done: result,
      };
      items.push({ key: `a${e.seq ?? e.ts}`, kind: "tool", text: toolSummary(tool), toolUseId: ev.toolUseId, tool, ts: e.ts });
    } else if (ev.kind === "turn_end") {
      items.push({ key: `t${e.seq ?? e.ts}`, kind: "turn_end", text: "", outcome: ev.outcome, costUsd: ev.costUsd, ts: e.ts });
    } else if (ev.kind === "runtime_error") {
      items.push({ key: `e${e.seq ?? e.ts}`, kind: "error", text: ev.message ?? "", ts: e.ts });
    }
  }
  return items;
}

/**
 * Qué mensajes tuyos esperan: los que llegaron con un turno abierto. Como el
 * hub (claude-runtime: priority next/later), un steer entra tras la siguiente
 * herramienta (o al cerrar el turno) y un «queue», al cerrar el turno; en los
 * runtimes de un proceso por turno (process-turn-session) todo espera al
 * cierre. Un mensaje con el agente libre abre turno y no espera; «interrupt»
 * tampoco. El turno también se cierra sin turn_end: si el proceso muere
 * (runtime_error) o si la sesión estuvo en reposo (parada) en `restSeq`.
 */
class PendingTracker {
  private open = false;
  private list: FeedItem[] = [];
  private lastSeq = -Infinity;

  constructor(private readonly hints: QueueHints) {}

  see(kind: string, seq: number | undefined): void {
    const rest = this.hints.restSeq;
    if (rest !== undefined && seq !== undefined && this.lastSeq <= rest && seq > rest) this.close();
    if (seq !== undefined) this.lastSeq = seq;
    if (kind === "tool_result" && this.hints.steerMidTurn) this.deliver((it) => it.mode !== "queue");
    else if (kind === "turn_end" || kind === "runtime_error") return this.close();
    if (kind !== "user_message") this.open = true;
  }

  private close(): void {
    this.deliver(() => true);
    this.open = false;
  }

  /** Un user_message; `it` solo si es tuyo (los avisos de agentes no esperan aquí). */
  sent(it: FeedItem | null): void {
    if (it && this.open && it.mode !== "interrupt") {
      it.pending = true;
      this.list.push(it);
    }
    this.open = true;
  }

  private deliver(which: (it: FeedItem) => boolean): void {
    this.list = this.list.filter((it) => {
      if (!which(it)) return true;
      it.pending = false;
      return false;
    });
  }
}

/** Contexto que ocupa la conversación: lo leído por petición en el último turno medido (transcript.rs). */
export function contextTokens(events: SessionEventPayload[]): number {
  for (let i = events.length - 1; i >= 0; i--) {
    const { kind, usage, numTurns } = events[i]!.event;
    if (kind !== "turn_end" || !usage) continue;
    const total = usage.inputTokens + usage.cacheReadTokens + usage.cacheCreationTokens;
    if (total > 0) return Math.floor(total / Math.max(1, numTurns ?? 1));
  }
  return 0;
}

/** Una línea por llamada: «Bash · git log» (el hub ya antepone el nombre). */
export function toolSummary(t: { name: string; summary: string }): string {
  const s = t.summary.trim().split("\n")[0] ?? "";
  if (!s) return t.name;
  return s.startsWith(`${t.name} · `) || s === t.name ? s : `${t.name} · ${s}`;
}

/** «Interrupted · $0.01» (TurnEndRow de Compose). El fin normal no se pinta en el chat (Feed): solo cortes y errores. */
export function turnEndText(outcome: string | undefined, costUsd: number | undefined): string {
  const head = outcome === "interrupted" ? "Interrupted" : outcome === "error" ? "Turn ended with an error" : "Turn finished";
  return costUsd && costUsd > 0 ? `${head} · ${formatUsd(costUsd)}` : head;
}

export function formatUsd(usd: number): string {
  const cents = Math.round(usd * 100);
  if (cents < 1) return "<$0.01";
  return `$${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

/** `input` como líneas legibles «clave: valor» (nada de JSON crudo): lo
 * anidado baja un nivel con sangría y las listas llevan «- », como YAML. */
export function toolInputLines(input: unknown): string[] {
  if (input === undefined || input === null) return [];
  if (typeof input !== "object") return String(input).split("\n");
  return valueLines(input, "");
}

function scalar(v: unknown): string | null {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v.replace(/\s+/g, " ").trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return null;
}

function valueLines(v: unknown, pad: string): string[] {
  if (Array.isArray(v)) {
    if (v.length === 0) return [`${pad}(empty)`];
    return v.flatMap((item) => {
      const s = scalar(item);
      if (s !== null) return [`${pad}- ${s}`];
      const inner = valueLines(item, `${pad}  `);
      return inner.length ? [`${pad}- ${inner[0]!.trimStart()}`, ...inner.slice(1)] : [];
    });
  }
  return Object.entries(v as Record<string, unknown>).flatMap(([k, val]) => {
    const s = scalar(val);
    if (s !== null) return [`${pad}${k}: ${s}`];
    if (Array.isArray(val) && val.length === 0) return [`${pad}${k}: (empty)`];
    return [`${pad}${k}:`, ...valueLines(val, `${pad}  `)];
  });
}

/** Agrupa avisos seguidos del mismo hilo (mismo `sessionId`): cada hilo sale
 * como una sola fila «Name replied →», abra o no el hilo. */
export function groupNotices(items: FeedItem[]): Array<FeedItem | { key: string; group: FeedItem[] }> {
  const out: Array<FeedItem | { key: string; group: FeedItem[] }> = [];
  let run: FeedItem[] = [];
  const flush = () => {
    if (run.length >= 2) out.push({ key: `g${run[0]!.key}`, group: run });
    else out.push(...run);
    run = [];
  };
  for (const it of items) {
    const sid = it.from?.kind === "agent" ? it.from.sessionId : null;
    if (sid && run.length > 0 && run[0]!.from?.kind === "agent" && run[0]!.from.sessionId === sid) {
      run.push(it);
    } else {
      if (run.length) flush();
      if (sid) run = [it];
      else out.push(it);
    }
  }
  if (run.length) flush();
  return out;
}
