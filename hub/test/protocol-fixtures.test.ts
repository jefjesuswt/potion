import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { HubMessages, PersonaSummary, SessionSummary } from "../src/protocol/index.ts";

// Contrato: los fixtures que usa la UI deben validar contra los esquemas del hub.
const dir = join(import.meta.dir, "../../protocol/examples");
const load = (name: string) => JSON.parse(readFileSync(join(dir, name), "utf8"));

describe("protocol/examples", () => {
  test.each([
    ["personas.json", z.array(PersonaSummary)],
    ["sessions.json", z.array(SessionSummary)],
    ["permissions.json", z.array(HubMessages["permission.requested"])],
    ["session-events.json", z.array(HubMessages["session.event"])],
    ["quota.json", HubMessages.quota],
  ] as const)("%s cumple el esquema", (file, schema) => {
    const result = (schema as z.ZodType).safeParse(load(file));
    expect(result.success ? "ok" : JSON.stringify(result.error.issues)).toBe("ok");
  });
});
