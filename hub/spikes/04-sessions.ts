// Spike 04 — sesiones por persona, resume, persona inyectada, RAM y uso.
// 1. Sesión A aprende un secreto. Sesión B (misma persona, nueva) no debe saberlo.
// 2. Reanudar A con `resume` debe recordarlo.
// 3. A y B corren a la vez: ¿cuánta RAM ocupa cada proceso?
// 4. systemPrompt preset + append (soul.md) se respeta.
// 5. Qué trae el uso: result.usage, total_cost_usd, modelUsage y rate_limit_event.
import { query, type Options } from "@anthropic-ai/claude-agent-sdk";
import { readFileSync } from "node:fs";
import { baseOptions, logger } from "./lib.ts";

const log = logger("04-sessions");
const SOUL = "Eres Kai, un worker conciso. Firma SIEMPRE cada respuesta con la línea final: — Kai";
const persona = (extra: Partial<Options> = {}) =>
  baseOptions({ systemPrompt: { type: "preset", preset: "claude_code", append: SOUL, excludeDynamicSections: true }, tools: [], ...extra });

function rssMb(pid: number): number | null {
  try {
    const m = readFileSync(`/proc/${pid}/status`, "utf8").match(/VmRSS:\s+(\d+)/);
    return m ? Math.round(Number(m[1]) / 1024) : null;
  } catch { return null; }
}

async function ask(label: string, prompt: string, extra: Partial<Options> = {}) {
  const q = query({ prompt, options: persona(extra) });
  let sessionId = "", text = "", rss: number | null = null;
  for await (const m of q) {
    log.msg(m);
    if (m.type === "system" && m.subtype === "init") {
      sessionId = m.session_id;
      const init = await q.initializationResult();
      rss = rssMb((init as any).pid);
    }
    if (m.type === "result") {
      text = "result" in m ? m.result : "";
      log.note(`${label} usage=${JSON.stringify(m.usage)} modelUsage=${JSON.stringify(m.modelUsage)}`);
    }
  }
  log.note(`${label}: session=${sessionId} rss=${rss}MB respuesta=${JSON.stringify(text)}`);
  return { sessionId, text, rss };
}

const a = await ask("A", "La palabra secreta es CALABAZA. Responde solo OK.");
const [b, a2] = await Promise.all([
  ask("B (nueva)", "¿Cuál es la palabra secreta? Si no la sabes, responde NO-SE."),
  ask("A (resume)", "¿Cuál es la palabra secreta? Responde solo la palabra.", { resume: a.sessionId }),
]);

log.note("---- resumen ----");
log.note(`B nueva no la sabe: ${!b.text.includes("CALABAZA")}  (${JSON.stringify(b.text)})`);
log.note(`A reanudada la recuerda: ${a2.text.includes("CALABAZA")}  mismo session_id: ${a2.sessionId === a.sessionId}`);
log.note(`soul respetado (firma "— Kai"): A=${a.text.includes("— Kai")} B=${b.text.includes("— Kai")} A2=${a2.text.includes("— Kai")}`);
log.note(`RSS por proceso (MB): A=${a.rss} B=${b.rss} A2=${a2.rss}`);
