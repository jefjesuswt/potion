// Pide el enlace firmado de una evidencia (`evidence.link`, vale 15 min) y, si
// es texto, lo descarga. `retry` pide un enlace nuevo.
import { useCallback, useEffect, useState } from "react";
import { useHub } from "../client/context.tsx";

export type EvidenceFile =
  | { phase: "loading" }
  | { phase: "failed"; message: string; url?: string }
  | { phase: "ready"; url: string; text: string };

export function useEvidenceFile(
  cardId: string,
  evidenceId: string,
  asText: boolean,
): { file: EvidenceFile; fail: (message: string, url: string) => void; retry: () => void } {
  const hub = useHub();
  const [file, setFile] = useState<EvidenceFile>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    const load = async (): Promise<EvidenceFile> => {
      const { path: url } = await hub.request<{ path: string }>("evidence.link", { cardId, evidenceId });
      if (!asText) return { phase: "ready", url, text: "" };
      const res = await fetch(url, { signal: abort.signal });
      const text = await res.text();
      if (!res.ok) throw new Error(text || `The hub answered ${res.status}.`);
      return { phase: "ready", url, text };
    };
    setFile({ phase: "loading" });
    load()
      .catch((e: unknown): EvidenceFile => ({ phase: "failed", message: e instanceof Error ? e.message : String(e) }))
      .then((next) => {
        if (!abort.signal.aborted) setFile(next);
      });
    return () => abort.abort();
  }, [hub, cardId, evidenceId, asText, attempt]);
  const fail = useCallback((message: string, url: string) => setFile({ phase: "failed", message, url }), []);
  return { file, fail, retry: () => setAttempt((n) => n + 1) };
}
