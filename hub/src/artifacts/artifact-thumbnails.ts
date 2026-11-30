import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { chromiumExecutable } from "../browser/chromium-process.ts";
import { artifactsDir, type ArtifactStore } from "./artifact-store.ts";

/** Captura `url` en un PNG `out`. Los tests ponen una falsa. */
export type Screenshot = (url: string, out: string) => Promise<void>;

/** `chromium --screenshot`: un proceso corto con su propio perfil (no toca el del usuario ni el del navegador compartido). */
export function chromiumScreenshot(profileDir: string): Screenshot {
  return async (url, out) => {
    mkdirSync(profileDir, { recursive: true });
    const proc = Bun.spawn(
      [chromiumExecutable(), "--headless=new", `--user-data-dir=${profileDir}`, "--hide-scrollbars", "--window-size=960,600", `--screenshot=${out}`, url],
      { stdout: "ignore", stderr: "ignore" },
    );
    const timer = setTimeout(() => proc.kill(), 20_000);
    await proc.exited;
    clearTimeout(timer);
  };
}

/**
 * Vistas previas de los artefactos para la galería: una por versión, en `<artifact>/thumbs/v<N>.png`
 * (fuera de las carpetas `v<N>`, así no se sirven). De una en una: cada captura es un Chromium.
 */
export class ArtifactThumbnails {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: ArtifactStore,
    private readonly url: (projectDir: string, name: string) => string,
    private readonly shoot: Screenshot,
  ) {}

  async get(projectDir: string, name: string): Promise<{ version: number; data: string } | null> {
    const version = this.store.get(projectDir, name).latest;
    const file = join(artifactsDir(projectDir), name, "thumbs", `v${version}.png`);
    if (!existsSync(file)) {
      const run = this.queue.then(async () => {
        if (existsSync(file)) return;
        mkdirSync(join(file, ".."), { recursive: true });
        // A un temporal y luego rename: quien pregunte mientras se escribe no lee un PNG a medias.
        const tmp = file.replace(/\.png$/, ".tmp.png"); // .png: Chromium elige el formato por la extensión
        await this.shoot(this.url(projectDir, name), tmp);
        if (existsSync(tmp)) renameSync(tmp, file);
      });
      this.queue = run.catch(() => {});
      await run.catch((err) => console.warn(`[artifacts] sin vista previa de ${name}: ${(err as Error).message}`));
    }
    return existsSync(file) ? { version, data: readFileSync(file).toString("base64") } : null;
  }
}
