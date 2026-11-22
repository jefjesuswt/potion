// Genera protocol/schema/*.json a partir de los esquemas zod del hub.
// Los esquemas zod son la fuente de verdad; la app Kotlin consume los JSON Schema.
import { z } from "zod";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ClientMessages, HubMessages, SessionEvent, PROTOCOL_VERSION } from "../src/protocol/index.ts";

const out = join(import.meta.dir, "../../protocol/schema");
mkdirSync(out, { recursive: true });

const toSchema = (msgs: Record<string, z.ZodType>) =>
  Object.fromEntries(Object.entries(msgs).map(([k, s]) => [k, z.toJSONSchema(s, { io: "input" })]));

const write = (name: string, body: unknown) =>
  writeFileSync(join(out, name), JSON.stringify({ protocolVersion: PROTOCOL_VERSION, ...(body as object) }, null, 2) + "\n");

write("client-messages.json", { messages: toSchema(ClientMessages) });
write("hub-messages.json", { messages: toSchema(HubMessages) });
write("session-event.json", { schema: z.toJSONSchema(SessionEvent) });
console.log(`schemas escritos en ${out}`);
