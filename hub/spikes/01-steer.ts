// Spike 01 — streaming input y steer.
// Pregunta: si mandamos un mensaje mientras el agente trabaja, ¿cuándo lo lee?
// Variante A: priority "next" (por defecto) → ¿lo lee en el mismo turno, tras la tool en curso?
// Variante B: priority "later" → ¿espera al final del turno y abre uno nuevo?
import { query } from "@anthropic-ai/claude-agent-sdk";
import { baseOptions, inputQueue, logger } from "./lib.ts";

const TASK =
  "Ejecuta estos comandos con Bash, uno por llamada y en orden, sin paralelizar: " +
  "`sleep 4 && echo uno`, `sleep 4 && echo dos`, `sleep 4 && echo tres`. " +
  "Al terminar responde solo con la palabra FIN.";

async function run(variant: "next" | "later") {
  const log = logger(`01-steer-${variant}`);
  const input = inputQueue();
  input.push(TASK);
  const q = query({
    prompt: input.iterable,
    options: baseOptions({ canUseTool: async (_t, input) => ({ behavior: "allow", updatedInput: input }) }),
  });

  let steered = false;
  let results = 0;
  for await (const m of q) {
    log.msg(m);
    if (!steered && m.type === "assistant" && (m.message.content as any[]).some((b) => b.type === "tool_use")) {
      steered = true;
      log.note(`STEER (priority=${variant}) enviado mientras corre la primera tool`);
      input.push(
        "Cambio de planes: no ejecutes ningún comando más después del que ya está corriendo. Responde solo STEER-OK.",
        { priority: variant },
      );
    }
    if (m.type === "result") {
      if (++results >= 2) break;
      // Tras el primer resultado esperamos 15 s por si el steer abre un turno nuevo.
      setTimeout(() => { log.note("timeout: no hubo segundo turno"); input.end(); q.close(); }, 15_000).unref();
    }
  }
  input.end();
  q.close();
  log.note(`resultados: ${results}`);
}

await run((process.argv[2] as "next" | "later") ?? "next");
