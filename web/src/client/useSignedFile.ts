// Pide el enlace firmado de un archivo del hub (`evidence.link` de una
// evidencia o `attachment.link` de un adjunto del chat; valen 15 min) y, si es
// texto, lo descarga. `retry` pide un enlace nuevo.
import { useCallback, useEffect, useState } from "react";
import { useHub } from "./context.tsx";

export type SignedFile =
  | { phase: "loading" }
  | { phase: "failed"; message: string; url?: string }
  | { phase: "ready"; url: string; text: string };

export type SignedFileRequest =
  | { type: "evidence.link"; payload: { cardId: string; evidenceId: string } }
  | { type: "attachment.link"; payload: { sessionId: string; attachmentId: string } };

/** Enlaces aún válidos por petición: un mensaje que se vuelve a montar no parpadea ni pide otro. */
const links = new Map<string, { url: string; expiresAt: number }>();
const MARGIN_MS = 60_000;

function cached(key: string, asText: boolean): SignedFile {
  const hit = asText ? undefined : links.get(key);
  return hit && hit.expiresAt - MARGIN_MS > Date.now() ? { phase: "ready", url: hit.url, text: "" } : { phase: "loading" };
}

export function useSignedFile(
  req: SignedFileRequest,
  asText = false,
): { file: SignedFile; fail: (message: string, url: string) => void; retry: () => void } {
  const hub = useHub();
  // La petición llega como objeto nuevo en cada render: la clave es su contenido.
  const key = JSON.stringify(req);
  const [file, setFile] = useState<SignedFile>(() => cached(key, asText));
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    const hit = attempt === 0 ? cached(key, asText) : { phase: "loading" as const };
    if (hit.phase === "ready") {
      setFile(hit);
      return;
    }
    links.delete(key);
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
      links.delete(key); // p. ej. el hub se reinició y la firma ya no vale: el próximo montaje pide otro
      setFile({ phase: "failed", message, url });
    },
    [key],
  );
  return { file, fail, retry: () => setAttempt((n) => n + 1) };
}
