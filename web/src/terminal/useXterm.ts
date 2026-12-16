// Monta xterm en un elemento y lo quita al desmontar. `term` es null mientras carga.
import type { Terminal } from "@xterm/xterm";
import { useEffect, useRef, useState, type RefObject } from "react";

export function useXterm(readOnly: boolean): { host: RefObject<HTMLDivElement | null>; term: Terminal | null; failed: boolean; retry: () => void } {
  const host = useRef<HTMLDivElement>(null);
  const [term, setTerm] = useState<Terminal | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    let mounted: Terminal | null = null;
    setFailed(false);
    import("./xterm.ts")
      .then((m) => (alive && host.current ? m.mountXterm(host.current, readOnly) : null))
      .then(
        (t) => {
          if (!alive) return t?.dispose();
          mounted = t;
          setTerm(t);
        },
        () => alive && setFailed(true),
      );
    return () => {
      alive = false;
      mounted?.dispose();
      setTerm(null);
    };
  }, [readOnly, attempt]);
  return { host, term, failed, retry: () => setAttempt((n) => n + 1) };
}
