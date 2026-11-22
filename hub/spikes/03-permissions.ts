// Spike 03 — canUseTool y reinitialize().
// 1. ¿Qué campos llegan en options (requestId, suggestions, decisionReason, defaultToNo…)?
// 2. Denegar con mensaje: ¿qué hace el agente?
// 3. Dejar un permiso pendiente, llamar reinitialize(): ¿se re-despacha el mismo requestId?
//    Resolver ambas promesas: ¿la duplicada rompe algo? (idempotencia)
import { query, type CanUseTool, type PermissionResult } from "@anthropic-ai/claude-agent-sdk";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { baseOptions, inputQueue, logger, SANDBOX, sleep } from "./lib.ts";

const log = logger("03-permissions");
rmSync(join(SANDBOX, "a.txt"), { force: true });
rmSync(join(SANDBOX, "b.txt"), { force: true });

let calls = 0;
const pending = new Map<string, Array<(r: PermissionResult) => void>>();

const canUseTool: CanUseTool = (toolName, input, options) => {
  calls++;
  const { signal, ...rest } = options;
  log.note(`canUseTool #${calls} tool=${toolName} input=${JSON.stringify(input).slice(0, 120)} options=${JSON.stringify(rest)}`);
  const file = String((input as any).file_path ?? "");
  // Fase 1: a.txt → denegar con mensaje.
  if (file.endsWith("a.txt")) return Promise.resolve({ behavior: "deny", message: "El usuario no quiere a.txt; usa b.txt." });
  // Fase 2: b.txt → dejar pendiente para probar reinitialize().
  return new Promise((resolve) => {
    const list = pending.get(options.requestId) ?? [];
    list.push(resolve);
    pending.set(options.requestId, list);
  });
};

const input = inputQueue();
input.push("Crea con la herramienta Write el archivo a.txt con el texto hola. Si no puedes, sigue la indicación que recibas.");
const q = query({ prompt: input.iterable, options: baseOptions({ canUseTool }) });

let reinitDone = false;
(async () => {
  // Esperar a que haya un permiso pendiente para b.txt.
  while (pending.size === 0) await sleep(200);
  await sleep(1500);
  log.note(`pendientes antes de reinitialize: ${JSON.stringify([...pending].map(([k, v]) => [k, v.length]))}`);
  const r = await q.reinitialize();
  log.note(`reinitialize() resolvió (keys): ${Object.keys(r ?? {}).join(",")}`);
  await sleep(2500);
  log.note(`pendientes después: ${JSON.stringify([...pending].map(([k, v]) => [k, v.length]))}`);
  reinitDone = true;
  for (const [id, list] of pending) {
    list.forEach((resolve, i) => {
      log.note(`resolviendo ${id} copia #${i + 1} → allow`);
      resolve({ behavior: "allow" });
    });
  }
})();

let results = 0;
for await (const m of q) {
  log.msg(m);
  if (m.type === "result") {
    if (++results === 1) input.push("Ahora crea con Write el archivo b.txt con el texto chau.");
    else break;
  }
}
input.end();
q.close();
log.note(`canUseTool llamado ${calls} veces; reinit=${reinitDone}`);
