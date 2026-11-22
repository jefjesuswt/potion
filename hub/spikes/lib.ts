// Helpers compartidos por los spikes de la fase 0.
import { mkdirSync, appendFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import type { Options, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";

const here = dirname(fileURLToPath(import.meta.url));
export const SANDBOX = join(here, ".sandbox");
const OUT = join(here, "out");
mkdirSync(SANDBOX, { recursive: true });
mkdirSync(OUT, { recursive: true });

// Binario oficial ya instalado y logueado: no usamos el que trae el SDK.
const CLAUDE = execSync("command -v claude", { shell: "/bin/sh" }).toString().trim();

export function baseOptions(extra: Partial<Options> = {}): Options {
  return {
    model: "haiku",
    cwd: SANDBOX,
    pathToClaudeCodeExecutable: CLAUDE,
    settingSources: [], // aislado de hooks/CLAUDE.md del usuario
    maxTurns: 12,
    ...extra,
  };
}

/** Cola de entrada para streaming input: push() desde fuera, el SDK la consume. */
export function inputQueue() {
  const buffer: SDKUserMessage[] = [];
  let wake: (() => void) | null = null;
  let closed = false;
  const iterable: AsyncIterable<SDKUserMessage> = {
    async *[Symbol.asyncIterator]() {
      while (true) {
        while (buffer.length) yield buffer.shift()!;
        if (closed) return;
        await new Promise<void>((r) => (wake = r));
        wake = null;
      }
    },
  };
  return {
    iterable,
    push(text: string, extra: Partial<SDKUserMessage> = {}) {
      buffer.push({
        type: "user",
        message: { role: "user", content: text },
        parent_tool_use_id: null,
        ...extra,
      } as SDKUserMessage);
      wake?.();
    },
    end() {
      closed = true;
      wake?.();
    },
  };
}

/** Logger con tiempo relativo; guarda también un JSONL en out/<name>.jsonl. */
export function logger(name: string) {
  const t0 = Date.now();
  const file = join(OUT, `${name}.jsonl`);
  writeFileSync(file, "");
  const ms = () => String(Date.now() - t0).padStart(6) + "ms";
  return {
    note(msg: string) {
      console.log(`${ms()}  ▶ ${msg}`);
      appendFileSync(file, JSON.stringify({ t: Date.now() - t0, note: msg }) + "\n");
    },
    msg(m: SDKMessage) {
      appendFileSync(file, JSON.stringify({ t: Date.now() - t0, m }) + "\n");
      const line = summarize(m);
      if (line) console.log(`${ms()}  ${line}`);
    },
  };
}

export function summarize(m: SDKMessage): string | null {
  switch (m.type) {
    case "system":
      return m.subtype === "init" ? `system/init session=${m.session_id} model=${(m as any).model}` : `system/${(m as any).subtype}`;
    case "assistant": {
      const parts = (m.message.content as any[]).map((b) =>
        b.type === "text" ? `text: ${JSON.stringify(b.text).slice(0, 120)}` :
        b.type === "tool_use" ? `tool_use ${b.name} ${JSON.stringify(b.input).slice(0, 100)}` : b.type,
      );
      return `assistant  ${parts.join(" | ")}`;
    }
    case "user": {
      const c = (m.message as any).content;
      if (typeof c === "string") return `user(echo) ${JSON.stringify(c).slice(0, 100)}`;
      const parts = (c as any[]).map((b) =>
        b.type === "tool_result" ? `tool_result ${JSON.stringify(typeof b.content === "string" ? b.content : b.content?.[0]?.text ?? "").slice(0, 60)}` :
        b.type === "text" ? `text ${JSON.stringify(b.text).slice(0, 100)}` : b.type,
      );
      return `user  ${parts.join(" | ")}`;
    }
    case "result":
      return `RESULT ${m.subtype} turns=${m.num_turns} cost=$${m.total_cost_usd?.toFixed(4)} ${"result" in m ? JSON.stringify(m.result).slice(0, 80) : ""}`;
    case "rate_limit_event":
      return `rate_limit ${JSON.stringify(m.rate_limit_info)}`;
    default:
      return null;
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
