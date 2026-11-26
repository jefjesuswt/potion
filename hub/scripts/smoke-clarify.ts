// Clarify de punta a punta contra Claude real (haiku): el agente llama a mcp__potion__clarify con las
// 8 preguntas del fixture y el hub queda abierto para responderlas desde la app (docs/features/clarify.md).
//   bun scripts/smoke-clarify.ts            → imprime la URL y el token para la app; Ctrl+C para salir
//   SMOKE_PORT=4517 SMOKE_ANSWER=1 …        → puerto fijo; SMOKE_ANSWER responde él mismo (sin app)
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TokenStore } from "../src/api/token-store.ts";
import { createHub } from "../src/app.ts";
import { HubClient } from "../src/client/hub-client.ts";
import type { QuestionSet } from "../src/protocol/index.ts";
import { ClaudeRuntime } from "../src/runtime/claude/claude-runtime.ts";
import { findExecutable } from "../src/shared/find-executable.ts";

const TOKEN = "smoke";
const fixture = (JSON.parse(readFileSync(join(import.meta.dir, "../../protocol/examples/question-sets.json"), "utf8")) as QuestionSet[])[0]!;
// El mismo set, con las claves en español de la herramienta (las de la skill clarify-artifact).
const clarifyArgs = {
  titulo: fixture.title,
  subtitulo: fixture.subtitle,
  preguntas: fixture.questions.map((q) => ({
    id: q.id,
    titulo: q.title,
    grupo: q.group,
    contexto: q.context,
    clave: q.key,
    multiple: q.multiple,
    decidida: q.decided,
    opciones: q.options.map((o) => ({ id: o.id, texto: o.text, detalle: o.detail, recomendada: o.recommended })),
  })),
};

const home = mkdtempSync(join(tmpdir(), "potion-smoke-clarify-"));
const personaDir = join(home, "personas", "kai");
mkdirSync(personaDir, { recursive: true });
writeFileSync(join(personaDir, "persona.yaml"), "id: kai\nname: Kai\nrole: worker\nmodel: haiku\nmaxTurns: 6\ncolor: teal\ntools:\n  allow: []\n");

const projectDir = mkdtempSync(join(tmpdir(), "potion-smoke-clarify-project-"));

const hub = createHub({
  dbPath: join(home, "hub.sqlite"),
  personasDir: join(home, "personas"),
  host: "127.0.0.1",
  port: Number(process.env.SMOKE_PORT ?? 0),
  maxConcurrentSessions: 2,
  minFreeMemoryMb: 512,
  runtime: new ClaudeRuntime({ executable: findExecutable("claude"), settingSources: [] }),
  tokens: TokenStore.fixed(TOKEN),
});
const client = await HubClient.connect(hub.url);
await client.request("hello", { token: TOKEN });
console.log(`hub: ${hub.url}  token: ${TOKEN}`);
console.log(`app: cargo run --manifest-path gpui/Cargo.toml -- --url ${hub.url} --token ${TOKEN}`);

client.onAny((m) => {
  const p = m.payload as any;
  if (m.type === "session.status") console.log(`status → ${p.state}`);
  if (m.type === "questions.changed") console.log(`questions ${p.id} ${p.status} (${p.questions.length} preguntas, toolUseId ${p.toolUseId ?? "-"})`);
  if (m.type === "session.event" && p.event.kind === "tool_result") console.log(`tool_result: ${p.event.output ?? p.event.summary}`);
  if (m.type === "session.event" && p.event.kind === "text") console.log(`agente: ${p.event.text}`);
});

// El JSON va en el soul para que el chat quede corto y la tarjeta respondida se vea en su sitio.
const soul = [
  "Respondes en español, muy breve.",
  "Cuando te pidan el clarify de las notificaciones push, llama UNA vez a mcp__potion__clarify con exactamente este JSON como argumentos, sin cambiar nada:",
  "```json",
  JSON.stringify(clarifyArgs),
  "```",
  "Cuando vuelva, responde con una lista corta: id de cada pregunta y lo que eligió el usuario.",
].join("\n");
writeFileSync(join(personaDir, "soul.md"), soul);
await client.request("session.start", { personaId: "kai", projectDir, title: "Notificaciones push", text: "Hazme el clarify de las notificaciones push." });

if (process.env.SMOKE_ANSWER) {
  const set = await client.waitFor("questions.changed", (p) => p.status === "pending", 120_000);
  await client.request("questions.answer", { setId: set.id, answers: { Q1: { options: ["a"], note: "" }, Q3: { options: [], note: "En ~/.potion" } } });
  await client.waitFor("session.event", (p) => p.event.kind === "turn_end", 120_000);
  client.close();
  await hub.close();
  process.exit(0);
}
