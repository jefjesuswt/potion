// Cómo se dibuja cada llamada a herramienta (lógica pura): icono por tipo,
// estado por color, una línea legible sin JSON crudo, las herramientas de
// Potion y la delegación como mini cards, y las rachas largas agrupadas en un
// desplegable (como Claude Code).
import type { FeedItem, ToolInfo } from "./transcript.ts";

export type ToolKind = "terminal" | "read" | "edit" | "search" | "web" | "agent" | "question" | "potion" | "other";
export type ToolStatus = "running" | "ok" | "error" | "unknown";

const KIND: Record<string, ToolKind> = {
  bash: "terminal", shell: "terminal", killshell: "terminal", bashoutput: "terminal",
  read: "read", notebookread: "read", ls: "read",
  write: "edit", edit: "edit", multiedit: "edit", notebookedit: "edit",
  grep: "search", glob: "search", toolsearch: "search",
  webfetch: "web", websearch: "web",
  task: "agent", agent: "agent",
  askuserquestion: "question",
};

export function toolKind(name: string): ToolKind {
  if (name.startsWith("mcp__potion__")) return "potion";
  if (name.startsWith("mcp__")) return "other";
  return KIND[name.toLowerCase()] ?? "other";
}

export function toolStatus(t: ToolInfo, live: boolean): ToolStatus {
  if (t.isError) return "error";
  if (t.done) return "ok";
  return live ? "running" : "unknown";
}

/** Nombre visible: «mcp__browser__click» → «browser · click». */
export function toolName(name: string): string {
  const m = /^mcp__([^_]+(?:_[^_]+)*)__(.+)$/.exec(name);
  return m ? `${m[1]} · ${m[2]}` : name;
}

function firstQuestion(input: unknown): string | null {
  const qs = (input as { questions?: Array<{ question?: string }> } | null)?.questions;
  return Array.isArray(qs) && qs[0]?.question ? qs[0].question : null;
}

function firstString(input: unknown): string | null {
  if (!input || typeof input !== "object") return null;
  for (const v of Object.values(input as Record<string, unknown>)) if (typeof v === "string" && v.trim()) return v;
  return null;
}

/** Lo que va tras «Nombre ·»: el resumen del hub salvo que sea JSON, que se
 * cambia por algo legible (la pregunta, el primer texto) o se omite. */
export function toolDetail(t: ToolInfo): string {
  const raw = t.summary.trim().split("\n")[0] ?? "";
  const rest = raw.startsWith(`${t.name} · `) ? raw.slice(t.name.length + 3) : raw === t.name ? "" : raw;
  if (!rest.startsWith("{") && !rest.startsWith("[")) return rest;
  const human = firstQuestion(t.input) ?? firstString(t.input);
  return human ? human.replace(/\s+/g, " ").trim() : "";
}

export interface MiniCard {
  title: string;
  detail: string;
}

const STATUS: Record<string, string> = {
  backlog: "Backlog", ready: "Ready", in_progress: "In progress", review: "Review",
  verified: "Verified", done: "Done", blocked: "Blocked",
};

/** Herramientas de Potion y delegación como mini card (título + detalle). */
export function miniCard(t: ToolInfo): MiniCard | null {
  const i = (t.input ?? {}) as Record<string, unknown>;
  const s = (k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
  if (toolKind(t.name) === "agent") return { title: "Delegated to an agent", detail: s("description") || s("prompt").split("\n")[0] || "" };
  if (!t.name.startsWith("mcp__potion__")) return null;
  const op = t.name.slice("mcp__potion__".length);
  switch (op) {
    case "card_move": return { title: `Moved a card to ${STATUS[s("to")] ?? s("to")}`, detail: s("reason") };
    case "card_comment": return { title: "Commented on a card", detail: s("text").split("\n")[0] ?? "" };
    case "evidence_attach": return { title: "Attached evidence", detail: s("path").split("/").pop() ?? "" };
    case "board_get": return { title: "Read the board", detail: "" };
    case "harness_run": return { title: "Ran the gates", detail: "" };
    case "progress": return { title: "Updated the plan", detail: s("title") || (typeof i.done === "number" ? `${i.done} done` : "") };
    case "step": return { title: "Reported a step", detail: s("note") };
    case "memory_write": return { title: "Updated its memory", detail: "" };
    case "user_profile_write": return { title: "Updated your profile", detail: "" };
    case "artifact_publish": return { title: "Published a page", detail: s("title") || s("name") };
    case "web_search": return { title: "Searched the web", detail: s("query") };
    case "clarify": return { title: "Asked you questions", detail: s("titulo") };
    default: return { title: op.replace(/_/g, " "), detail: firstString(t.input) ?? "" };
  }
}

export type FeedRow = FeedItem | { key: string; tools: FeedItem[] };

/** Desde 3 llamadas seguidas (sin mini cards) se agrupan en un desplegable. */
export const GROUP_FROM = 3;

export function groupTools<T extends FeedItem | { key: string; group: FeedItem[] }>(rows: T[]): Array<T | { key: string; tools: FeedItem[] }> {
  const out: Array<T | { key: string; tools: FeedItem[] }> = [];
  let run: FeedItem[] = [];
  const flush = () => {
    if (run.length >= GROUP_FROM) out.push({ key: `tg${run[0]!.key}`, tools: run });
    else out.push(...(run as unknown as T[]));
    run = [];
  };
  for (const r of rows) {
    const it = r as FeedItem;
    if (!("group" in r) && it.kind === "tool" && it.tool && !miniCard(it.tool)) run.push(it);
    else {
      flush();
      out.push(r);
    }
  }
  flush();
  return out;
}

/** Estado de un grupo: corre si alguna corre; error si alguna falló. */
export function groupStatus(tools: FeedItem[], live: boolean): ToolStatus {
  const st = tools.map((t) => toolStatus(t.tool!, live));
  if (st.includes("running")) return "running";
  if (st.includes("error")) return "error";
  return st.every((s) => s === "ok") ? "ok" : "unknown";
}

/** «Ran 4 tools · Bash, Read» (los tipos distintos, en orden). */
export function groupLabel(tools: FeedItem[]): string {
  const names = [...new Set(tools.map((t) => toolName(t.tool!.name)))];
  const shown = names.slice(0, 3).join(", ") + (names.length > 3 ? "…" : "");
  return `Ran ${tools.length} tools · ${shown}`;
}
