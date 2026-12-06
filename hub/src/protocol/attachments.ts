import { z } from "zod";

/** Adjuntos del compositor (decisión 0051 §4). Solo metadatos: la ruta absoluta solo la ve el agente. */
export const AttachmentKind = z.enum(["image", "pdf", "text"]);
export type AttachmentKind = z.infer<typeof AttachmentKind>;

export const AttachmentMeta = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  mime: z.string().min(1),
  size: z.number().int().nonnegative(),
  kind: AttachmentKind,
});
export type AttachmentMeta = z.infer<typeof AttachmentMeta>;

/** Límites de la decisión 0051 §4. */
export const ATTACHMENT_LIMITS = {
  /** Por archivo. */
  image: 10 * 1024 * 1024,
  pdf: 20 * 1024 * 1024,
  text: 2 * 1024 * 1024,
  /** Por mensaje. */
  maxFiles: 8,
  maxTotal: 40 * 1024 * 1024,
  /** Texto/código que Claude recibe inline en vez de como ruta. */
  claudeInlineTextMax: 64 * 1024,
} as const;
