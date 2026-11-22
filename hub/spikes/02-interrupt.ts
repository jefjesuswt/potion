// Spike 02 — interrupt.
// Variante "call": q.interrupt() mientras corre una tool larga, luego un mensaje nuevo.
//   ¿Qué devuelve interrupt()? ¿Cómo termina el turno? ¿La sesión sigue viva?
// Variante "now": mensaje con priority "now" (sin origin) → según la doc, interrumpe el turno.
import { query } from "@anthropic-ai/claude-agent-sdk";
import { baseOptions, inputQueue, logger } from "./lib.ts";

const TASK = "Ejecuta con Bash `sleep 20 && echo largo` y luego responde solo con LISTO.";

async function run(variant: "call" | "now") {
  const log = logger(`02-interrupt-${variant}`);
  const input = inputQueue();
  input.push(TASK);
  const q = query({
    prompt: input.iterable,
    options: baseOptions({ canUseTool: async (_t, i) => ({ behavior: "allow", updatedInput: i }) }),
  });

  let fired = false;
  let results = 0;
  for await (const m of q) {
    log.msg(m);
    if (!fired && m.type === "assistant" && (m.message.content as any[]).some((b) => b.type === "tool_use")) {
      fired = true;
      setTimeout(async () => {
        if (variant === "call") {
          log.note("interrupt() llamado");
          const r = await q.interrupt();
          log.note(`interrupt() resolvió: ${JSON.stringify(r)}`);
          input.push("Olvida lo anterior. Responde solo POST-INTERRUPT.");
        } else {
          log.note('mensaje priority="now" enviado');
          input.push("Para. Responde solo NOW-OK.", { priority: "now" });
        }
      }, 3000);
    }
    if (m.type === "result") {
      log.note(`result subtype=${m.subtype}`);
      if (++results >= 2) break;
      setTimeout(() => { log.note("timeout: no hubo segundo turno"); input.end(); q.close(); }, 20_000).unref();
    }
  }
  input.end();
  q.close();
  log.note(`resultados: ${results}`);
}

await run((process.argv[2] as "call" | "now") ?? "call");
