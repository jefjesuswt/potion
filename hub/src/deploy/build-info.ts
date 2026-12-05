import { version } from "../../package.json";

/** Lo graba `scripts/deploy.ts` al compilar (`--define POTION_BUILD_COMMIT='"abc1234"'`). */
declare const POTION_BUILD_COMMIT: string | undefined;

/** Versión de Potion y commit del que salió este hub ("dev" si corre desde el código). */
export const BUILD = {
  version,
  commit: typeof POTION_BUILD_COMMIT === "string" && POTION_BUILD_COMMIT ? POTION_BUILD_COMMIT : "dev",
} as const;

/** El binario compilado (no `bun src/main.ts`): solo ese se puede servir a los nodos. */
export const isCompiledBinary = (execPath = process.execPath): boolean => !/\/bun(-[\w.]+)?$/.test(execPath);

export const buildLabel = (): string => `potion-hub ${BUILD.version} (${BUILD.commit})`;
