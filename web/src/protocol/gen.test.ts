// El generado va al día con protocol/schema: si alguien cambia el protocolo
// (hub) sin regenerar en ambos lados, esto falla. Rojo antes de `bun run gen`.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..", "..", "..");
const OUT = join(ROOT, "web", "src", "protocol", "gen.ts");

describe("protocol generado", () => {
  test("gen.ts existe y refleja protocol/schema", async () => {
    expect(existsSync(OUT)).toBe(true);
    const proc = Bun.spawn(["bun", "scripts/gen-protocol.ts", "--check"], {
      cwd: join(ROOT, "web"),
      stdout: "pipe",
      stderr: "pipe",
    });
    const code = await proc.exited;
    const err = await new Response(proc.stderr).text();
    expect(`${err} (exit ${code})`).toBe(` (exit 0)`);
  });

  test("welcome/hello del generado cubren el handshake", () => {
    const src = readFileSync(OUT, "utf8");
    expect(src).toContain("HUB_MESSAGE_TYPES");
    expect(src).toContain('"welcome"');
    expect(src).toContain('"hello"');
    expect(src).toContain("PROTOCOL_VERSION");
  });
});
