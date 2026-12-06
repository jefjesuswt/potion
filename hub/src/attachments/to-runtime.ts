import { readFileSync } from "node:fs";
import { ATTACHMENT_LIMITS } from "../protocol/attachments.ts";
import type { StoredAttachment } from "./attachment-store.ts";

export type AgentAttachment = StoredAttachment;

/** `[adjunto: /ruta/absoluta]` por archivo: lo que reciben opencode y agy (sin bloques). */
export function attachmentLines(files: AgentAttachment[]): string[] {
  return files.map((f) => `[adjunto: ${f.path}]`);
}

/** Texto del usuario + líneas de adjuntos para runtimes sin bloques (opencode, agy). */
export function messageWithAttachments(text: string, files: AgentAttachment[]): string {
  if (!files.length) return text;
  return `${text}\n${attachmentLines(files).join("\n")}`;
}

export type ClaudeImageMedia = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

export type ClaudeContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: ClaudeImageMedia; data: string } };

/**
 * Contenido para Claude: el texto del usuario va primero; las imágenes como bloques de imagen;
 * el texto/código ≤ 64 KB como bloque de texto con cabecera; PDF y texto mayor como ruta
 * absoluta con una nota para que el agente los lea con `Read` (0051 §4).
 */
export function claudeContent(text: string, files: AgentAttachment[]): string | ClaudeContentBlock[] {
  if (!files.length) return text;
  const head: ClaudeContentBlock = { type: "text", text };
  const blocks: ClaudeContentBlock[] = [head];
  const appendPath = (path: string) => {
    head.text += `\n[adjunto: ${path}]`;
  };
  for (const f of files) {
    if (f.kind === "image" && isClaudeImageMime(f.mime)) {
      try {
        const data = readFileSync(f.path).toString("base64");
        blocks.push({ type: "image", source: { type: "base64", media_type: f.mime, data } });
        continue;
      } catch {
        appendPath(f.path);
        continue;
      }
    }
    if (f.kind === "text" && f.size <= ATTACHMENT_LIMITS.claudeInlineTextMax) {
      try {
        const body = readFileSync(f.path, "utf8");
        blocks.push({ type: "text", text: `[adjunto: ${f.name}]\n${body}` });
        continue;
      } catch {
        // Si no se puede leer, cae a la ruta como los grandes.
      }
    }
    appendPath(f.path);
  }
  return blocks;
}

function isClaudeImageMime(mime: string): mime is ClaudeImageMedia {
  return mime === "image/png" || mime === "image/jpeg" || mime === "image/webp" || mime === "image/gif";
}
