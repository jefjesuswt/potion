// Pide el enlace firmado de un archivo del hub (`evidence.link` de una
// evidencia o `attachment.link` de un adjunto del chat; valen 15 min) y, si es
// texto, lo descarga. `retry` pide un enlace nuevo. Los enlaces de imagen y
// vídeo se reutilizan mientras valen (signedLinkCache.ts); si uno de la caché
// falla (el hub se reinició), se pide otro una vez antes de enseñar el error.
import { useCallback, useEffect, useRef, useState } from "react";
import { useHub } from "./context.tsx";
import { onLinkError, SignedLinkCache } from "./signedLinkCache.ts";

export type SignedFile =
  | { phase: "loading" }
  | { phase: "failed"; message: string; url?: string }
  | { phase: "ready"; url: string; text: string };

export type SignedFileRequest =
  | { type: "evidence.link"; payload: { cardId: string; evidenceId: string } }
  | { type: "attachment.link"; payload: { sessionId: string; attachmentId: string } };

const links = new SignedLinkCache();

function cached(key: string, asText: boolean): SignedFile | null {
  const hit = asText ? undefined : links.get(key);
  return hit ? { phase: "ready", url: hit.url, text: "" } : null;
}

export function useSignedFile(
  req: SignedFileRequest,
  asText = false,
): { file: SignedFile; fail: (message: string, url: string) => void; retry: () => void } {
  const hub = useHub();
  // La petición llega como objeto nuevo en cada render: la clave es su contenido.
  const key = JSON.stringify(req);
  const [file, setFile] = useState<SignedFile>(() => cached(key, asText) ?? { phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  /** El enlace en pantalla salió de la caché (aún no se ha pedido uno nuevo). */
  const fromCache = useRef(false);
  useEffect(() => {
    const abort = new AbortController();
    const hit = attempt === 0 ? cached(key, asText) : null;
    fromCache.current = hit !== null;
    if (hit) {
      setFile(hit);
      return;
    }
    links.drop(key);
    const { type, payload } = JSON.parse(key) as SignedFileRequest;
    const load = async (): Promise<SignedFile> => {
      const { path: url, expiresAt } = await hub.request<{ path: string; expiresAt: number }>(type, payload);
      if (!asText) {
        links.set(key, { url, expiresAt });
        return { phase: "ready", url, text: "" };
      }
      const res = await fetch(url, { signal: abort.signal });
      const text = await res.text();
      if (!res.ok) throw new Error(text || `The hub answered ${res.status}.`);
      return { phase: "ready", url, text };
    };
    setFile({ phase: "loading" });
    load()
      .catch((e: unknown): SignedFile => ({ phase: "failed", message: e instanceof Error ? e.message : String(e) }))
      .then((next) => {
        if (!abort.signal.aborted) setFile(next);
      });
    return () => abort.abort();
  }, [hub, key, asText, attempt]);
  const fail = useCallback(
    (message: string, url: string) => {
      links.drop(key);
      if (onLinkError(fromCache.current) === "refresh") {
        fromCache.current = false;
        setAttempt((n) => n + 1);
        return;
      }
      setFile({ phase: "failed", message, url });
    },
    [key],
  );
  return { file, fail, retry: () => setAttempt((n) => n + 1) };
}
