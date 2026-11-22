// Smoke test de la fase 1 contra Claude real (haiku, poca cuota), a través de todo el hub.
// Hace como cliente lo que hará la app: abrir sesión, aprobar un Bash, steer, interrupt.
//   bun scripts/smoke.ts
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TokenStore } from "../src/api/token-store.ts";
import { createHub } from "../src/app.ts";
import { HubClient } from "../src/client/hub-client.ts";
import { ClaudeRuntime } from "../src/runtime/claude/claude-runtime.ts";
import { findExecutable } from "../src/shared/find-executable.ts";

const home = mkdtempSync(join(tmpdir(), "potion-smoke-"));
const personaDir = join(home, "personas", "smoke");
mkdirSync(personaDir, { recursive: true });
writeFileSync(join(personaDir, "persona.yaml"), "id: smoke\nname: Smoke\nrole: worker\nmodel: haiku\nmaxTurns: 12\ntools:\n  allow: []\n");
writeFileSync(join(personaDir, "soul.md"), "Respondes en español, muy breve.");
const projectDir = mkdtempSync(join(tmpdir(), "potion-smoke-project-"));

const hub = createHub({
  dbPath: join(home, "hub.sqlite"),
  personasDir: join(home, "personas"),
  host: "127.0.0.1",
  port: 0,
  maxConcurrentSessions: 2,
  minFreeMemoryMb: 1024,
  runtime: new ClaudeRuntime({ executable: findExecutable("claude"), settingSources: [] }),
  tokens: TokenStore.fixed("smoke"),
});
const client = await HubClient.connect(hub.url);
await client.request("hello", { token: "smoke" });

const t0 = Date.now();
const log = (msg: string) => console.log(`${String(Date.now() - t0).padStart(6)}ms  ${msg}`);
client.onAny((m) => {
  const p = m.payload as any;
  if (m.type === "session.event" && p.event.kind !== "text_delta") log(`event ${p.event.kind} ${JSON.stringify(p.event.summary ?? p.event.text ?? p.event.outcome ?? "").slice(0, 80)}`);
  if (m.type === "session.status") log(`status → ${p.state}`);
  if (m.type === "permission.requested") log(`PERMISO ${p.inputSummary}`);
  if (m.type === "quota") log(`cuota 5h ${Math.round((p.fiveHour?.utilization ?? 0) * 100)} %`);
});

/** Aprueba (como el botón de la app) cada petición de permiso que llegue. */
client.onAny((m) => {
  if (m.type === "permission.requested") {
    const p = m.payload as { requestId: string };
    void client.request("permission.respond", { requestId: p.requestId, decision: "allow" });
  }
});

const checks: [string, boolean][] = [];
const textAfter = async (sessionId: string, fromIndex: number) =>
  client.received
    .slice(fromIndex)
    .filter((m) => m.type === "session.event" && (m.payload as any).sessionId === sessionId && (m.payload as any).event.kind === "text")
    .map((m) => (m.payload as any).event.text as string)
    .join(" ");
const turnEnd = (sessionId: string, fromIndex: number, outcome?: string) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout esperando turn_end")), 90_000);
    const check = () =>
      client.received.slice(fromIndex).some(
        (m) => m.type === "session.event" && (m.payload as any).sessionId === sessionId && (m.payload as any).event.kind === "turn_end" && (!outcome || (m.payload as any).event.outcome === outcome),
      );
    if (check()) return resolve();
    const off = client.onAny(() => check() && (clearTimeout(timer), off(), resolve()));
  });

try {
  // 1) Abrir sesión + permiso aprobado + steer.
  let mark = client.received.length;
  const s = (await client.request("session.start", {
    personaId: "smoke",
    projectDir,
    text: "Ejecuta con Bash, uno por llamada y en orden: `sleep 4 && touch uno.txt`, `sleep 4 && touch dos.txt`, `sleep 4 && touch tres.txt`. Al terminar responde solo FIN.",
  })) as { id: string };
  await client.waitFor("session.event", (e) => e.sessionId === s.id && e.event.kind === "tool_use", 60_000);
  log("STEER enviado");
  await client.request("session.send", { sessionId: s.id, text: "Cambio de planes: no ejecutes más comandos después del actual. Responde solo STEER-OK.", mode: "steer" });
  await turnEnd(s.id, mark);
  const steerText = await textAfter(s.id, mark);
  const bashCalls = client.received.slice(mark).filter((m) => m.type === "permission.requested").length;
  checks.push(["permiso de Bash aprobado desde el cliente", bashCalls >= 1]);
  checks.push([`steer obedecido (texto: ${JSON.stringify(steerText).slice(0, 60)}, permisos pedidos: ${bashCalls})`, steerText.includes("STEER-OK") && bashCalls === 1]);

  // 2) Interrupt durante una herramienta larga.
  mark = client.received.length;
  await client.request("session.send", { sessionId: s.id, text: "Ejecuta con Bash `sleep 20 && echo largo` y luego responde LISTO." });
  await client.waitFor("session.event", (e) => e.sessionId === s.id && e.event.kind === "tool_use", 60_000, mark);
  await Bun.sleep(2500);
  log("INTERRUPT enviado");
  await client.request("session.interrupt", { sessionId: s.id, text: "Olvida lo anterior. Responde solo POST-INTERRUPT." });
  await turnEnd(s.id, mark, "interrupted");
  const afterInterrupt = client.received.length;
  await turnEnd(s.id, afterInterrupt, "success");
  const postText = await textAfter(s.id, afterInterrupt);
  checks.push(["interrupt corta el turno (outcome interrupted)", true]);
  checks.push([`la sesión sigue viva tras interrupt (texto: ${JSON.stringify(postText).slice(0, 40)})`, postText.includes("POST-INTERRUPT")]);
  checks.push(["la cuota llegó al cliente", client.received.some((m) => m.type === "quota")]);
} catch (err) {
  checks.push([`error: ${(err as Error).message}`, false]);
} finally {
  console.log("\n---- resultado ----");
  for (const [name, ok] of checks) console.log(`${ok ? "✅" : "❌"} ${name}`);
  client.close();
  await hub.close();
  process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
}
