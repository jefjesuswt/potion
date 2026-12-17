// La página en vivo (LiveScreen.kt): pinta el último fotograma del hub y le manda
// el ratón y las teclas. Solo recibe fotogramas mientras se ve.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import { latestOnly } from "./latestOnly.ts";
import { keyInput, type PageInput } from "./pageInput.ts";
import { attachPointer } from "./pointer.ts";
import { watchScreen } from "./screenWatch.ts";
import type { BrowserFrame } from "./types.ts";

const onVisibility = (fn: () => void) => {
  document.addEventListener("visibilitychange", fn);
  return () => document.removeEventListener("visibilitychange", fn);
};
const useVisible = (): boolean => useSyncExternalStore(onVisibility, () => document.visibilityState === "visible", () => true);

async function paint(canvas: HTMLCanvasElement, frame: BrowserFrame): Promise<void> {
  const bytes = Uint8Array.from(atob(frame.data), (c) => c.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
  if (canvas.width !== image.width) canvas.width = image.width;
  if (canvas.height !== image.height) canvas.height = image.height;
  canvas.getContext("2d")?.drawImage(image, 0, 0);
  image.close();
}

export function LiveScreen({ projectDir, input, connected, label }: { projectDir: string; input: PageInput; connected: boolean; label: string }): ReactElement {
  const client = useHub();
  const visible = useVisible();
  const canvas = useRef<HTMLCanvasElement>(null);
  const page = useRef<{ width: number; height: number } | null>(null);
  const online = useRef(connected);
  online.current = connected;
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !connected || !visible) return;
    const show = latestOnly(async (f: BrowserFrame) => {
      await paint(el, f);
      page.current = { width: f.width, height: f.height };
      setPainted(true);
    });
    const off = client.subscribe((msg) => {
      if (msg.type !== "browser.frame") return;
      const f = msg.payload as BrowserFrame;
      if (f.projectDir === projectDir) show(f);
    });
    const stop = watchScreen(projectDir, el);
    return () => {
      off();
      stop();
    };
  }, [client, projectDir, connected, visible]);

  useEffect(() => attachPointer(canvas.current!, input, () => (online.current ? page.current : null)), [input]);

  return (
    <>
      <canvas
        ref={canvas}
        className="browser__canvas"
        data-testid="browser_screen"
        tabIndex={0}
        role="application"
        aria-label={`Live page: ${label}`}
        onKeyDown={(e) => {
          const key = keyInput(e);
          if (!key) return;
          e.preventDefault();
          e.stopPropagation(); // Escape es de la página: la hoja no se cierra.
          if (connected) void input.key(key).catch(() => undefined);
        }}
        onPaste={(e) => {
          e.preventDefault();
          if (connected) void input.type(e.clipboardData.getData("text/plain")).catch(() => undefined);
        }}
      />
      {!painted && <p className="browser__loading">Loading page…</p>}
    </>
  );
}
