import { extname } from "node:path";
import { ATTACHMENT_LIMITS, type AttachmentKind } from "../protocol/attachments.ts";
import { DomainError } from "../shared/domain-error.ts";

export type UploadFile = { name: string; mime: string; size: number; bytes: Uint8Array };

const IMAGE_EXTS = new Map([
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".gif", "image/gif"],
]);

const TEXT_EXTS = new Set([
  ".txt", ".md", ".markdown", ".mdown", ".rst", ".log",
  ".json", ".jsonl", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".conf",
  ".sh", ".bash", ".zsh", ".fish", ".py", ".pyi",
  ".js", ".mjs", ".cjs", ".jsx", ".ts", ".mts", ".cts", ".tsx",
  ".java", ".kt", ".kts", ".c", ".h", ".cc", ".cpp", ".hpp", ".cs",
  ".go", ".rs", ".rb", ".php", ".swift", ".scala", ".lua", ".pl", ".r",
  ".sql", ".graphql", ".gql", ".proto", ".html", ".htm", ".css", ".scss", ".less",
  ".xml", ".vue", ".svelte", ".dockerfile", ".env",
]);

export function assertUuid(value: string, what: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new DomainError("invalid", `Invalid ${what} "${value}".`);
  }
}

export function checkMessageLimits(ids: string[]): void {
  if (ids.length > ATTACHMENT_LIMITS.maxFiles) {
    throw new DomainError("invalid", `Max ${ATTACHMENT_LIMITS.maxFiles} files, 40 MB per message.`);
  }
  const seen = new Set<string>();
  for (const id of ids) {
    assertUuid(id, "attachment");
    if (seen.has(id)) throw new DomainError("invalid", `Duplicate attachment "${id}".`);
    seen.add(id);
  }
}

export function checkTotalSize(files: { size: number }[]): void {
  const total = files.reduce((n, f) => n + f.size, 0);
  if (total > ATTACHMENT_LIMITS.maxTotal) {
    throw new DomainError("invalid", "Max 8 files, 40 MB per message.");
  }
  if (files.length > ATTACHMENT_LIMITS.maxFiles) {
    throw new DomainError("invalid", `Max ${ATTACHMENT_LIMITS.maxFiles} files, 40 MB per message.`);
  }
}

/** Clasifica y valida un archivo subido: tipo, límite por archivo y UTF-8 en textos. */
export function classify(file: UploadFile): { kind: AttachmentKind; name: string; mime: string } {
  const name = sanitizeName(file.name);
  const ext = extname(name);
  if (!ext) throw new DomainError("invalid", "Unsupported file type.");
  if (ext === ".svg" || file.mime === "image/svg+xml") {
    throw new DomainError("invalid", "Unsupported file type.");
  }
  const imageMime = IMAGE_EXTS.get(ext);
  if (imageMime) {
    if (file.size > ATTACHMENT_LIMITS.image) throw new DomainError("invalid", "Max 10 MB per image.");
    return { kind: "image", name, mime: imageMime };
  }
  if (ext === ".pdf") {
    if (file.size > ATTACHMENT_LIMITS.pdf) throw new DomainError("invalid", "Max 20 MB per PDF.");
    return { kind: "pdf", name, mime: "application/pdf" };
  }
  if (TEXT_EXTS.has(ext)) {
    if (file.size > ATTACHMENT_LIMITS.text) throw new DomainError("invalid", "Max 2 MB per text file.");
    assertUtf8(file.bytes);
    const mime = file.mime.startsWith("text/") || file.mime === "application/json" ? file.mime : "text/plain";
    return { kind: "text", name, mime };
  }
  throw new DomainError("invalid", "Unsupported file type.");
}

function assertUtf8(bytes: Uint8Array): void {
  if (bytes.includes(0)) throw new DomainError("invalid", "Unsupported file type.");
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new DomainError("invalid", "Unsupported file type.");
  }
}

/** Basename sin `..`, sin caracteres de control y con la extensión intacta. */
export function sanitizeName(raw: string): string {
  const base = String(raw ?? "").replace(/\\/g, "/").split("/").pop() ?? "";
  const clean = base.replace(/[\x00-\x1f\x7f]/g, "").trim().replace(/^\.+/, "");
  const name = clean || "archivo";
  const ext = extname(name).toLowerCase();
  const stem = (ext ? name.slice(0, -ext.length) : name).slice(0, 100) || "archivo";
  return `${stem}${ext}`.slice(0, 128);
}
