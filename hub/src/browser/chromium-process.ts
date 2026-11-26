import { mkdirSync } from "node:fs";

/** Un Chromium vivo con su puerto CDP en 127.0.0.1. */
export type ChromiumHandle = { port: number; exited: Promise<number>; kill(): void };
/** Arranca Chromium para un perfil. Síncrono: el puerto se conoce al instante (lo necesita el MCP de la sesión). */
export type LaunchChromium = (profileDir: string) => ChromiumHandle;

const CANDIDATES = ["chromium", "chromium-browser", "google-chrome-stable", "google-chrome"];

/** El ejecutable: `POTION_CHROMIUM` o el primero del PATH. */
export function chromiumExecutable(): string {
  const fromEnv = process.env.POTION_CHROMIUM;
  if (fromEnv) return fromEnv;
  for (const name of CANDIDATES) {
    const path = Bun.which(name);
    if (path) return path;
  }
  throw new Error("Chromium is not installed (set POTION_CHROMIUM or install chromium).");
}

/** Un puerto libre de 127.0.0.1 (se suelta al momento; la carrera con otro proceso es despreciable). */
export function freePort(): number {
  const s = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  const port = s.port;
  s.stop(true);
  return port;
}

/**
 * Chromium headless (no abre ventanas en el escritorio del usuario) con su propio perfil.
 * `--remote-debugging-address=127.0.0.1`: CDP nunca sale de la máquina; la app lo ve por el hub.
 */
export const launchHeadlessChromium: LaunchChromium = (profileDir) => {
  mkdirSync(profileDir, { recursive: true });
  const port = freePort();
  const proc = Bun.spawn(
    [
      chromiumExecutable(),
      "--headless=new",
      `--remote-debugging-port=${port}`,
      "--remote-debugging-address=127.0.0.1",
      `--user-data-dir=${profileDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--window-size=1280,800",
      "about:blank",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  return { port, exited: proc.exited, kill: () => proc.kill() };
};

/** Espera a que CDP responda y devuelve el WebSocket del navegador. */
export async function waitForCdp(port: number, timeoutMs = 15_000): Promise<string> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const v = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()) as { webSocketDebuggerUrl: string };
      return v.webSocketDebuggerUrl;
    } catch {
      await Bun.sleep(100);
    }
  }
  throw new Error(`Chromium did not open its debugging port ${port} in time.`);
}
