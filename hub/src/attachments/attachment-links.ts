import { randomBytes } from "node:crypto";
import type { HandlerMap } from "../api/router.ts";
import { SignedFileLinks } from "../shared/signed-file-links.ts";
import { ATTACHMENTS_PATH } from "./attachment-route.ts";
import type { AttachmentStore } from "./attachment-store.ts";

/**
 * Enlaces firmados a los adjuntos de una sesión (`GET /attachments?session=…&id=…`): la web
 * enseña la miniatura en el compositor y en el mensaje enviado, y la abre a pantalla completa.
 */
export function attachmentLinks(store: Pick<AttachmentStore, "fileForSession">, secret = randomBytes(32).toString("hex")): SignedFileLinks {
  return new SignedFileLinks({ path: ATTACHMENTS_PATH, keys: ["session", "id"], resolve: (s, id) => store.fileForSession(s, id), secret });
}

export const attachmentHandlers = (links: SignedFileLinks): HandlerMap => ({
  "attachment.link": ({ sessionId, attachmentId }) => links.link(sessionId, attachmentId),
});
