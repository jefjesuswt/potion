// Lógica pura del chat (Web 1.1): sin React ni red, para `bun test`.
// Retrata los mapas chat.md, pie-del-compositor.md, menu-modelo-elegido.md,
// mensajes-del-sistema.md y contexto-del-agente.md (envío + adjuntos).

/** Sesión viva: la cabecera enseña `stop_session` (chat.md estado 1). */
export const LIVE_STATES = new Set(["queued", "starting", "idle", "running", "waiting_permission"]);

/** Chip de un aviso de Potion según su `topic`; desconocido (hub nuevo) → «Potion». */
export function potionTopicLabel(topic: string | null | undefined): string {
  switch (topic) {
    case "child_turn": return "Agent update";
    case "gate": return "Gate";
    case "verdict": return "Review verdict";
    case "answers": return "Answers";
    case "review": return "Review request";
    case "arena": return "Arena";
    case "debate": return "Debate";
    case "routine": return "Routine";
    default: return "Potion";
  }
}

/** El aviso sin el prefijo `[potion] ` que le pone el hub. */
export function potionNoticeText(text: string): string {
  return text.startsWith("[potion] ") ? text.slice("[potion] ".length) : text;
}

export type VerdictValue = "PASS" | "FAIL" | "BLOCKED";

/** Texto final del revisor partido en lo que dice y su veredicto. */
export function parseVerdict(text: string): { text: string; verdict: VerdictValue; reason: string } | null {
  if (!text.includes('"verdict"')) return null;
  const body = text.replace(/\s+$/, "");
  if (body.endsWith("```")) {
    const inner = body.slice(0, -3);
    const open = inner.lastIndexOf("```");
    if (open < 0) return null;
    const obj = parseObj(inner.slice(open + 3).replace(/^json/, "").trim());
    if (!obj) return null;
    return toVerdict(inner.slice(0, open), obj);
  }
  if (!body.endsWith("}")) return null;
  // El '{' más a la derecha que abre un objeto completo hasta el final es el del JSON final.
  // Ojo: JS trata lastIndexOf(x, -1) como desde 0 (Kotlin devuelve -1): el 0 se prueba una vez y se sale.
  let i = body.lastIndexOf("{");
  while (i >= 0) {
    const obj = parseObj(body.slice(i));
    if (obj) {
      const v = toVerdict(body.slice(0, i), obj);
      if (v) return v;
    }
    if (i === 0) break;
    i = body.lastIndexOf("{", i - 1);
  }
  return null;
}

function parseObj(s: string): { verdict?: unknown; reason?: unknown } | null {
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

function toVerdict(before: string, obj: { verdict?: unknown; reason?: unknown }): {
  text: string;
  verdict: VerdictValue;
  reason: string;
} | null {
  const value = obj.verdict;
  const verdict: VerdictValue | null = value === "PASS" || value === "FAIL" || value === "BLOCKED" ? value : null;
  if (!verdict) return null;
  return { text: before.trim(), verdict, reason: typeof obj.reason === "string" ? obj.reason : "" };
}

export interface CardRef {
  id: string;
  title: string;
  /** Estado del tablero (verified, done, …); archived marca la insignia. */
  status: string;
  archived: boolean;
}

export type CardLink =
  | { kind: "text"; text: string }
  | { kind: "card"; card: CardRef; short: string };

const UUID_RE = /card:([0-9a-fA-F-]{8,})/g;
const BARE_HEX_RE = /\b[0-9a-fA-F]{8}\b/g;
const FENCE_RE = /```[\s\S]*?(?:```|$)/g;

function norm(id: string): string {
  return id.replace(/-/g, "").toLowerCase();
}

/** Candidatas que casan: `card:<uuid>` vale con prefijo, el hex suelto exige coincidencia exacta de los 8. */
function matchCards(cards: CardRef[], raw: string): CardRef[] {
  const n = norm(raw);
  if (raw.includes("-")) return cards.filter((c) => norm(c.id).startsWith(n));
  return cards.filter((c) => norm(c.id).slice(0, 8) === n);
}

/**
 * Parte el texto en tramos con chips `card_link_<8>` (chat.md estados 5–9).
 * En bloque cercado sale literal; en línea (también entre comillas simples) pinta el chip.
 * El enlace corto tiene que ser inequívoco: cero o varias candidatas → texto normal.
 */
export function scanCardLinks(text: string, cards: CardRef[]): CardLink[] {
  const out: CardLink[] = [];
  const push = (t: string) => {
    if (t) out.push({ kind: "text", text: t });
  };
  let rest = text;
  // Los bloques cercados salen literales: se trocean primero y no se escanean.
  const fences: Array<[number, number]> = [];
  for (const m of text.matchAll(FENCE_RE)) fences.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  const inFence = (i: number) => fences.some(([a, b]) => i >= a && i < b);
  // Recoge los enlaces `card:…` fuera de cercas.
  const spans: Array<{ at: number; len: number; card: CardRef }> = [];
  for (const m of text.matchAll(UUID_RE)) {
    const at = m.index ?? 0;
    if (inFence(at)) continue;
    const found = matchCards(cards, m[1]);
    if (found.length === 1) spans.push({ at, len: m[0].length, card: found[0] });
  }
  // …y los hex sueltos de 8 fuera de cercas y que no son parte de un `card:`.
  for (const m of text.matchAll(BARE_HEX_RE)) {
    const at = m.index ?? 0;
    if (inFence(at)) continue;
    if (at >= 5 && text.slice(at - 5, at) === "card:") continue;
    const found = matchCards(cards, m[0]);
    if (text.slice(at, at + 8) !== m[0]) continue;
    if (found.length === 1) spans.push({ at, len: 8, card: found[0] });
  }
  spans.sort((a, b) => a.at - b.at);
  let pos = 0;
  for (const s of spans) {
    if (s.at < pos) continue; // solapa con un enlace anterior
    push(rest.slice(pos, s.at));
    out.push({ kind: "card", card: s.card, short: norm(s.card.id).slice(0, 8) });
    pos = s.at + s.len;
  }
  push(rest.slice(pos));
  void rest;
  return out;
}

export interface ChangesInfo {
  projectDir: string;
  isGit: boolean;
  branch: string | null;
  worktree?: boolean;
  chat?: boolean;
}

/** Etiqueta del pie: carpeta + rama/worktree, o «No environment» (pie-del-compositor.md). */
export function environmentLabel(c: ChangesInfo | null): { folder: string; branch: string | null; worktree: boolean; empty: boolean } {
  if (!c || c.chat) return { folder: "No environment", branch: null, worktree: false, empty: true };
  const folder = c.projectDir.replace(/\/+$/, "").split("/").pop() || c.projectDir;
  return { folder, branch: c.isGit ? c.branch : null, worktree: c.worktree === true, empty: false };
}

/** Nombre visible del modelo: catálogo y, si no, alias del SDK (SessionSettingsLabels.kt). */
export function modelLabel(model: string, models: Array<{ value: string; displayName: string }> = []): string {
  const found = models.find((m) => m.value === model);
  if (found) return found.displayName;
  const low = model.toLowerCase();
  if (low === "opus") return "Opus 5.5";
  if (low === "sonnet") return "Sonnet 5.5";
  if (low === "haiku") return "Haiku 5.5";
  if (low === "fable") return "Fable 5.2";
  const full = /^claude-(opus|sonnet|haiku|fable)-(\d+)-(\d+)$/.exec(low);
  if (full) return `${cap(full[1])} ${full[2]}.${full[3]}`;
  return model.includes("/") ? model.slice(model.indexOf("/") + 1) : model;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function effortLabel(e: string | null | undefined): string {
  switch (e) {
    case null:
    case undefined: return "Default";
    case "none": return "Off";
    case "minimal": return "Minimal";
    case "low": return "Low";
    case "medium": return "Medium";
    case "high": return "High";
    case "xhigh": return "Extra high";
    case "max": return "Max";
    default: return e;
  }
}

export function modeLabel(m: string): string {
  switch (m) {
    case "auto": return "Auto";
    case "plan": return "Plan";
    case "default": return "Manual";
    case "acceptEdits": return "Accept edits";
    case "dontAsk": return "Don't ask";
    default: return m;
  }
}

export function modelGroupKey(value: string, runtime: string): string {
  if (runtime === "agy") {
    const low = value.toLowerCase();
    if (low.startsWith("gemini")) return "gemini";
    if (low.startsWith("claude")) return "claude-agy";
    return "other";
  }
  return value.includes("/") ? value.slice(0, value.indexOf("/")) : runtime;
}

export function providerLabel(provider: string): string {
  switch (provider) {
    case "opencode": return "OpenCode Zen";
    case "opencode-go": return "OpenCode Go";
    case "gemini": return "Gemini";
    case "claude-agy": return "Claude via agy";
    case "other": return "Other";
    default: return provider;
  }
}

/** Adjuntos: clases, topes y validación todo-o-nada (contexto-del-agente.md estados 22–23). */
export type AttachmentKind = "image" | "pdf" | "text";

export const ATTACH_LIMITS = { maxFiles: 8, maxTotal: 40_000_000, maxImage: 10_000_000, maxPdf: 20_000_000, maxText: 2_000_000 } as const;

const TEXT_EXTS = new Set([
  "md", "markdown", "txt", "text", "csv", "tsv", "log", "kt", "kts", "java", "rs", "ts", "tsx",
  "js", "jsx", "mjs", "cjs", "json", "jsonl", "yaml", "yml", "toml", "xml", "html", "htm",
  "css", "scss", "sh", "bash", "zsh", "py", "rb", "go", "c", "h", "cpp", "hpp", "cs",
  "swift", "sql", "graphql", "proto", "gradle", "properties", "env", "dockerfile", "gitignore",
]);

export function attachmentKindOf(mime: string, name: string): AttachmentKind | null {
  const m = mime.toLowerCase().split(";")[0].trim();
  if (m === "application/pdf") return "pdf";
  if (m === "image/png" || m === "image/jpeg" || m === "image/webp" || m === "image/gif") return "image";
  if (m.startsWith("text/")) return "text";
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
  if (ext === "pdf") return "pdf";
  if (ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "webp" || ext === "gif") return "image";
  if (TEXT_EXTS.has(ext)) return "text";
  return null;
}

export function attachmentLimitFor(kind: AttachmentKind): { max: number; message: string } {
  if (kind === "image") return { max: ATTACH_LIMITS.maxImage, message: "Max 10 MB per image" };
  if (kind === "pdf") return { max: ATTACH_LIMITS.maxPdf, message: "Max 20 MB per PDF" };
  return { max: ATTACH_LIMITS.maxText, message: "Max 2 MB per text file" };
}

export type AttachmentRejection =
  | { kind: "limit"; message: string }
  | { kind: "unsupported" };

/** Todo o nada: cantidad → total → tipo → tamaño; null si el lote cabe. */
export function validateAttachments(existingBytes: number, existingCount: number, files: Array<{ name: string; mime: string; size: number }>): AttachmentRejection | null {
  let total = existingBytes;
  let count = existingCount;
  for (const f of files) {
    count++;
    if (count > ATTACH_LIMITS.maxFiles) return { kind: "limit", message: "Max 8 files, 40 MB per message" };
    total += f.size;
    if (total > ATTACH_LIMITS.maxTotal) return { kind: "limit", message: "Max 8 files, 40 MB per message" };
    const k = attachmentKindOf(f.mime, f.name);
    if (!k) return { kind: "unsupported" };
    const { max, message } = attachmentLimitFor(k);
    if (f.size > max) return { kind: "limit", message };
  }
  return null;
}

/** "1.2 MB", "4 KB", "900 B" (un decimal, base 1000 como el feature map). */
export function formatAttachmentSize(bytes: number): string {
  const one = (v: number) => String(Math.round(v * 10) / 10);
  if (bytes >= 1_000_000) return `${one(bytes / 1_000_000)} MB`;
  if (bytes >= 1_000) return `${one(bytes / 1_000)} KB`;
  return `${bytes} B`;
}

export const CONTEXT_WINDOW_TOKENS = 200_000;

/** Fracción de la ventana de contexto usada (0–1). */
export function contextFraction(tokens: number): number {
  return Math.min(1, Math.max(0, tokens / CONTEXT_WINDOW_TOKENS));
}
