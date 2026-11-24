import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Harness } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";

export { Gate, Harness } from "../protocol/index.ts";

export const HARNESS_PATH = join(".potion", "harness.json");

export class HarnessError extends DomainError {}

/** Lee y escribe el harness de un proyecto. Sin archivo, `load` devuelve null: el proyecto aún no tiene gates. */
export const harnessFile = {
  load(projectDir: string): Harness | null {
    const file = join(projectDir, HARNESS_PATH);
    if (!existsSync(file)) return null;
    return parseHarness(readFileSync(file, "utf8"), file);
  },

  save(projectDir: string, harness: unknown): Harness {
    const valid = parseHarness(JSON.stringify(harness), HARNESS_PATH);
    const file = join(projectDir, HARNESS_PATH);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(valid, null, 2) + "\n");
    return valid;
  },
};

export function parseHarness(text: string, where: string): Harness {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    throw new HarnessError("invalid", `${where} isn't valid JSON: ${(err as Error).message}`);
  }
  const r = Harness.safeParse(json);
  if (!r.success) throw new HarnessError("invalid", `${where}: ${r.error.issues.map((i) => `${i.path.join(".") || "root"} ${i.message}`).join("; ")}`);
  return r.data;
}
