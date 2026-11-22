// Prueba real del criterio de la fase 3, con Claude (todo en haiku para gastar poco):
// el coordinador lanza 2 workers en worktrees y, a través de él, se le cambia la tarea a uno.
//   bun scripts/smoke-phase3.ts
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TokenStore } from "../src/api/token-store.ts";
import { createHub } from "../src/app.ts";
import { HubClient } from "../src/client/hub-client.ts";
import { ClaudeRuntime } from "../src/runtime/claude/claude-runtime.ts";
import { findExecutable } from "../src/shared/find-executable.ts";

const home = mkdtempSync(join(tmpdir(), "potion-smoke3-"));
const persona = (id: string, role: string, soul: string) => {
  mkdirSync(join(home, "personas", id), { recursive: true });
  writeFileSync(join(home, "personas", id, "persona.yaml"), `id: ${id}\nname: ${id}\nrole: ${role}\nmodel: haiku\nmaxTurns: 15\ntools:\n  allow: [Write, Read]\n`);
  writeFileSync(join(home, "personas", id, "soul.md"), soul);
};
persona("ada", "coordinador", "Respondes en español, muy breve. Haces exactamente lo que se te pide con tus herramientas de Potion.");
persona("kai", "worker", "Respondes en español, muy breve. Haces solo lo que dice el brief.");

const repo = mkdtempSync(join(tmpdir(), "potion-smoke3-repo-"));
const git = (...a: string[]) => Bun.spawnSync(["git", "-C", repo, ...a], { stdout: "ignore", stderr: "ignore" });
git("init", "-q", "-b", "main");
git("config", "user.email", "smoke@example.invalid");
git("config", "user.name", "Smoke");
writeFileSync(join(repo, "README.md"), "smoke\n");
git("add", ".");
git("commit", "-q", "-m", "inicio");

const hub = createHub({
  dbPath: join(home, "hub.sqlite"),
  personasDir: join(home, "personas"),
  host: "127.0.0.1",
  port: 0,
  maxConcurrentSessions: 3,
  minFreeMemoryMb: 1024,
  runtime: new ClaudeRuntime({ executable: findExecutable("claude"), settingSources: [] }),
  tokens: TokenStore.fixed("smoke"),
});
const client = await HubClient.connect(hub.url);
await client.request("hello", { token: "smoke" });

const t0 = Date.now();
const log = (m: string) => console.log(`${String(Math.round((Date.now() - t0) / 100) / 10).padStart(6)}s  ${m}`);
const titles = new Map<string, string>();
client.onAny((m) => {
  const p = m.payload as any;
  if (m.type === "permission.requested") void client.request("permission.respond", { requestId: p.requestId, decision: "allow" });
  if (m.type === "session.event" && ["tool_use", "user_message", "turn_end", "runtime_error"].includes(p.event.kind)) {
    const who = titles.get(p.sessionId) ?? p.sessionId.slice(0, 6);
    log(`${who.padEnd(10)} ${p.event.kind} ${JSON.stringify(p.event.summary ?? p.event.text ?? p.event.outcome ?? p.event.message ?? "").slice(0, 90)}`);
  }
});

const waitUntil = async (what: string, cond: () => boolean, ms = 120_000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`timeout: ${what}`);
    await Bun.sleep(500);
  }
};
const idle = (id: string) => hub.queries.list().find((s) => s.id === id)?.state === "idle";
const children = (parent: string) => hub.queries.list().filter((s) => s.parentSessionId === parent).sort((a, b) => a.createdAt - b.createdAt);
const history = (id: string) => hub.queries.history(id).map((e) => e.event);

const checks: [string, boolean][] = [];
try {
  const ada = (await client.request("session.start", {
    personaId: "ada",
    projectDir: repo,
    title: "Ada",
    text:
      "Usa session_start dos veces, con personaId kai y worktree true. " +
      "Primer brief: 'Crea con Write el archivo uno.txt con el texto UNO en tu directorio de trabajo y termina.' " +
      "Segundo brief: 'Espera instrucciones del coordinador y no hagas nada más.' " +
      "Luego responde solo LANZADOS.",
  })) as { id: string };
  titles.set(ada.id, "Ada");
  await waitUntil("dos workers lanzados", () => children(ada.id).length === 2);
  const [w1, w2] = children(ada.id);
  titles.set(w1!.id, "worker1");
  titles.set(w2!.id, "worker2");
  await waitUntil("todos en idle tras lanzar", () => [ada.id, w1!.id, w2!.id].every(idle));

  log("TÚ → Ada: cambia la tarea del worker2");
  await client.request("session.send", {
    sessionId: ada.id,
    text: `Usa session_send con sessionId ${w2!.id} y mode steer para decirle: 'Crea con Write el archivo tres.txt con el texto TRES y termina.' Luego responde solo HECHO.`,
  });
  await waitUntil("tres.txt en el worktree del worker2", () => existsSync(join(w2!.projectDir, "tres.txt")));
  await waitUntil("todo en idle al final", () => [ada.id, w1!.id, w2!.id].every(idle));

  const wt = join(home, "worktrees");
  checks.push(["Ada lanzó 2 sesiones hijas suyas", children(ada.id).length === 2]);
  checks.push(["cada worker en su propio worktree", w1!.projectDir.startsWith(wt) && w2!.projectDir.startsWith(wt) && w1!.projectDir !== w2!.projectDir]);
  checks.push(["worker1 hizo su tarea (uno.txt)", existsSync(join(w1!.projectDir, "uno.txt"))]);
  checks.push([
    "worker2 recibió la tarea nueva a través de Ada",
    history(w2!.id).some((e) => e.kind === "user_message" && e.text.includes("tres.txt")),
  ]);
  checks.push(["worker2 hizo la tarea nueva (tres.txt)", existsSync(join(w2!.projectDir, "tres.txt"))]);
  checks.push(["Ada recibió avisos de sus hijos", history(ada.id).some((e) => e.kind === "user_message" && e.text.startsWith("[potion]"))]);
  checks.push(["el repo original sigue limpio", !existsSync(join(repo, "uno.txt")) && !existsSync(join(repo, "tres.txt"))]);
} catch (err) {
  checks.push([`error: ${(err as Error).message}`, false]);
} finally {
  console.log("\n---- resultado ----");
  for (const [name, ok] of checks) console.log(`${ok ? "✅" : "❌"} ${name}`);
  client.close();
  await hub.close();
  process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
}
