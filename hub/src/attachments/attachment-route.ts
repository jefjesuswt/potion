import { z } from "zod";
import type { HttpRoute } from "../api/http-route.ts";
import type { TokenStore } from "../api/token-store.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { AttachmentStore } from "./attachment-store.ts";

export const ATTACHMENTS_PATH = "/attachments";

const Uuid = z.string().uuid();

export type AttachmentRouteDeps = {
  store: AttachmentStore;
  tokens: Pick<TokenStore, "verify">;
};

/**
 * `POST /attachments` (multipart, un archivo por petición) con `Authorization: Bearer <token>`.
 * Lleva `sessionId` o `draftId` (exactamente uno) y, con `draftId`, opcionalmente `projectDir`.
 * Responde `{ id, draftId?, sessionId?, name, mime, size, kind }` (0051 §4).
 */
export function attachmentRoute(d: AttachmentRouteDeps): HttpRoute {
  return {
    method: "POST",
    path: ATTACHMENTS_PATH,
    async handle(req) {
      const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
      if (!token || !d.tokens.verify(token)) return Response.json({ error: "unauthorized" }, { status: 401 });
      let form: FormData;
      try {
        form = await req.formData();
      } catch {
        return Response.json({ error: "Invalid multipart body." }, { status: 400 });
      }
      const sessionId = field(form, "sessionId");
      const draftId = field(form, "draftId");
      if ((sessionId && draftId) || (!sessionId && !draftId)) {
        return Response.json({ error: "Provide exactly one of sessionId or draftId." }, { status: 400 });
      }
      const file = form.get("file");
      if (!(file instanceof File)) return Response.json({ error: "Missing file." }, { status: 400 });
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const input = { name: file.name || "archivo", mime: file.type || "application/octet-stream", size: bytes.byteLength, bytes };
        if (sessionId) {
          if (!Uuid.safeParse(sessionId).success) return Response.json({ error: 'Invalid sessionId.' }, { status: 400 });
          const meta = d.store.saveForSession(sessionId, input);
          return Response.json({ ...meta, sessionId });
        }
        if (!Uuid.safeParse(draftId!).success) return Response.json({ error: "Invalid draftId." }, { status: 400 });
        const meta = d.store.saveDraft(draftId!, input);
        return Response.json({ ...meta, draftId });
      } catch (err) {
        if (err instanceof DomainError) {
          const status = err.code === "not_found" ? 404 : err.message.includes("remote nodes") ? 403 : 400;
          return Response.json({ error: err.message }, { status });
        }
        console.error("[attachments] subida fallida", err);
        return Response.json({ error: "Error interno del hub." }, { status: 500 });
      }
    },
  };
}

function field(form: FormData, name: string): string | undefined {
  const v = form.get(name);
  if (typeof v !== "string" || !v.trim()) return undefined;
  return v.trim();
}
