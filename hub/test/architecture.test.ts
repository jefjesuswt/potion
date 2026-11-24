import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

/**
 * Fronteras del hub (capa 3, docs/decisions/0025). Si uno falla, el mensaje dice qué import mover y por qué.
 * - protocol/ es el contrato con la app: solo zod y él mismo.
 * - El dominio no depende del transporte: de api/ solo tipos (interfaces como HttpRoute), nunca valores.
 * - app.ts (composición) solo lo importa main.ts (arranque), y main.ts no lo importa nadie.
 */
const SRC = resolve(import.meta.dir, "../src");

type Import = { from: string; spec: string; typeOnly: boolean };

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith(".ts") ? [join(dir, e.name)] : []));
}

/** Imports y re-exports de cada archivo, con la ruta relativa a src/ del destino si es local. */
function imports(): Import[] {
  const re = /^\s*(import|export)\s+(type\s+)?[^;]*?from\s+"([^"]+)"/gm;
  return sources(SRC).flatMap((file) => {
    const from = relative(SRC, file).replaceAll("\\", "/");
    return [...readFileSync(file, "utf8").matchAll(re)].map((m) => {
      const raw = m[3]!;
      const spec = raw.startsWith(".") ? relative(SRC, resolve(dirname(file), raw)).replaceAll("\\", "/") : raw;
      return { from, spec, typeOnly: Boolean(m[2]) };
    });
  });
}

const all = imports();
/** Raíces de composición: montan el hub con valores concretos de todas partes. */
const ROOTS = ["app.ts", "main.ts"];
const report = (bad: Import[], fix: string) => bad.map((i) => `${i.from} → ${i.spec}: ${fix}`);

describe("arquitectura del hub", () => {
  test("se leen los imports (si esto falla, el resto no comprueba nada)", () => {
    expect(all.length).toBeGreaterThan(100);
  });

  test("protocol/ solo depende de zod y de sí mismo", () => {
    const bad = all.filter((i) => i.from.startsWith("protocol/") && i.spec !== "zod" && !i.spec.startsWith("protocol/"));
    expect(report(bad, "the protocol is the contract with the app; move the shared type into protocol/ instead.")).toEqual([]);
  });

  test("el dominio solo toma tipos de api/ (el transporte), nunca valores", () => {
    const bad = all.filter((i) => !i.from.startsWith("api/") && !ROOTS.includes(i.from) && i.spec.startsWith("api/") && !i.typeOnly);
    expect(report(bad, "use `import type` for the interface, and wire the value in app.ts.")).toEqual([]);
  });

  test("app.ts solo lo importa main.ts; main.ts, nadie", () => {
    const bad = all.filter((i) => (i.spec === "app.ts" && i.from !== "main.ts") || i.spec === "main.ts");
    expect(report(bad, "app.ts only composes and main.ts only starts; depend on the module you need instead.")).toEqual([]);
  });
});
