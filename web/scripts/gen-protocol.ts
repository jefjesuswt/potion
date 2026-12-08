// Genera web/src/protocol/gen.ts desde protocol/schema/*.json.
// Los JSON los produce `bun run schema` en hub/ (hub/scripts/export-schema.ts):
// la fuente de verdad son los esquemas zod del hub; este script solo los refleja
// a TypeScript. `bun scripts/gen-protocol.ts --check` falla si el generado
// está desincronizado (lo usan `bun run build` y el test de protocolo).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = join(import.meta.dir, "..", "..");
const SCHEMA_DIR = join(ROOT, "protocol", "schema");
const OUT = join(ROOT, "web", "src", "protocol", "gen.ts");

const FILES = [
  "client-messages.json",
  "hub-messages.json",
  "client-responses.json",
  "error-codes.json",
  "session-event.json",
] as const;

function load(): Record<string, any> {
  const out: Record<string, any> = {};
  for (const f of FILES) {
    out[f] = JSON.parse(readFileSync(join(SCHEMA_DIR, f), "utf8"));
  }
  return out;
}

function hash(schemas: Record<string, any>): string {
  const h = createHash("sha256");
  for (const f of FILES) h.update(JSON.stringify(schemas[f]));
  return h.digest("hex").slice(0, 16);
}

function strList(xs: string[]): string {
  return xs.map((x) => `  "${x}",`).join("\n");
}

export function renderGen(schemas: Record<string, any>): string {
  const client = Object.keys(schemas["client-messages.json"].messages).sort();
  const hub = Object.keys(schemas["hub-messages.json"].messages).sort();
  const responses = Object.keys(schemas["client-responses.json"].responses).sort();
  const errors: string[] = (() => {
    const s = schemas["error-codes.json"].schema;
    return (s.enum ?? s.def?.values ?? []) as string[];
  })();
  const versions = new Set(
    FILES.map((f) => (schemas[f] as any).protocolVersion).filter(Boolean),
  );
  const version = versions.size === 1 ? [...versions][0] : "MIXED";
  const welcome = schemas["hub-messages.json"].messages.welcome;
  const hello = schemas["client-messages.json"].messages.hello;
  return `// GENERADO por web/scripts/gen-protocol.ts — no editar.
// protocolVersion=${version} schemaHash=${hash(schemas)}
export const PROTOCOL_VERSION = ${JSON.stringify(version)} as const;
export const SCHEMA_HASH = ${JSON.stringify(hash(schemas))} as const;
export const CLIENT_MESSAGE_TYPES = [
${strList(client)}
] as const;
export const HUB_MESSAGE_TYPES = [
${strList(hub)}
] as const;
export const CLIENT_RESPONSE_TYPES = [
${strList(responses)}
] as const;
export const ERROR_CODES = [
${strList(errors.sort())}
] as const;
export type ClientMessageType = (typeof CLIENT_MESSAGE_TYPES)[number];
export type HubMessageType = (typeof HUB_MESSAGE_TYPES)[number];
export type ErrorCode = (typeof ERROR_CODES)[number];
/** Contratos que el HubClient valida en caliente (formas JSON Schema, informativas). */
export const HELLO_SCHEMA = ${JSON.stringify(hello)} as const;
export const WELCOME_SCHEMA = ${JSON.stringify(welcome)} as const;
/** Capacidades que el hub anuncia en welcome (HubCapability del hub). */
export const HUB_CAPABILITIES = ["voice", "attachments"] as const;
export type HubCapability = (typeof HUB_CAPABILITIES)[number];
`;
}

const check = process.argv.includes("--check");
const schemas = load();
const rendered = renderGen(schemas);
if (check) {
  const current = existsSync(OUT) ? readFileSync(OUT, "utf8") : null;
  if (current !== rendered) {
    console.error("protocol desincronizado: corre `bun run gen` en web/ (y `bun run schema` en hub/ antes si cambiaste el protocolo).");
    process.exit(1);
  }
  console.log(`protocol ok (${schemas["client-messages.json"].protocolVersion}, ${Object.keys(schemas["hub-messages.json"].messages).length} mensajes hub).`);
} else {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, rendered);
  console.log(`generado ${OUT}`);
}
