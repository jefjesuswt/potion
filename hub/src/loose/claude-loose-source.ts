import { homedir } from "node:os";
import { join } from "node:path";
import {
  getSessionInfo,
  getSessionMessages,
  listSessions,
  type GetSessionMessagesOptions,
  type ListSessionsOptions,
  type SDKSessionInfo,
  type SessionMessage,
} from "@anthropic-ai/claude-agent-sdk";
import type { LooseHistory, LooseHistoryMessage, LooseMessageRole, LooseSession } from "../protocol/index.ts";
import { toMillis, type LooseHistoryOptions, type LooseListOptions, type LooseSource } from "./loose-source.ts";

/** Subconjunto de solo lectura del Agent SDK, inyectable para tests. */
export type ClaudeSessionSdk = {
  listSessions: (opts?: ListSessionsOptions) => Promise<SDKSessionInfo[]>;
  getSessionMessages: (sessionId: string, opts?: GetSessionMessagesOptions) => Promise<SessionMessage[]>;
  getSessionInfo?: (sessionId: string, opts?: { dir?: string }) => Promise<SDKSessionInfo | undefined>;
};

const DEFAULT_SDK: ClaudeSessionSdk = { listSessions, getSessionMessages, getSessionInfo };

/**
 * Descubre y lee sesiones de Claude Code mediante las funciones de solo lectura del Agent SDK
 * (`listSessions`, `getSessionInfo`, `getSessionMessages`). Nunca escribe en `~/.claude`.
 */
export class ClaudeLooseSource implements LooseSource {
  readonly runtime = "claude" as const;
  readonly canFork = true;

  constructor(private readonly sdk: ClaudeSessionSdk = DEFAULT_SDK) {}

  async searched(): Promise<string[]> {
    return [join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "projects")];
  }

  async list(opts?: LooseListOptions): Promise<LooseSession[]> {
    const rows = await this.sdk.listSessions(opts?.limit ? { limit: opts.limit } : undefined);
    const sessions = rows.map(toLooseSession).sort((a, b) => b.updatedAt - a.updatedAt);
    return opts?.limit !== undefined ? sessions.slice(0, opts.limit) : sessions;
  }

  async get(id: string): Promise<LooseSession | null> {
    const info = this.sdk.getSessionInfo
      ? await this.sdk.getSessionInfo(id)
      : (await this.sdk.listSessions()).find((s) => s.sessionId === id);
    return info ? toLooseSession(info) : null;
  }

  async history(id: string, opts?: LooseHistoryOptions): Promise<LooseHistory | null> {
    const raw = await this.sdk.getSessionMessages(id, {
      dir: opts?.projectDir,
      limit: opts?.limit,
      offset: opts?.offset,
    });
    if (raw.length === 0 && !(await this.get(id))) return null;
    const messages = raw.flatMap(toHistoryMessage);
    return { messages };
  }
}

function toLooseSession(s: SDKSessionInfo): LooseSession {
  const title = s.customTitle?.trim() || s.summary?.trim() || s.firstPrompt?.trim() || s.sessionId;
  return {
    runtime: "claude",
    id: s.sessionId,
    title,
    projectDir: s.cwd ?? "",
    ...(s.gitBranch ? { gitBranch: s.gitBranch } : {}),
    updatedAt: s.lastModified,
    ...(s.createdAt !== undefined ? { createdAt: s.createdAt } : {}),
    canFork: true,
  };
}

function toHistoryMessage(m: SessionMessage): LooseHistoryMessage[] {
  const role: LooseMessageRole = m.type === "assistant" ? "assistant" : m.type === "system" ? "system" : "user";
  const text = extractText(m.message);
  if (!text) return [];
  const raw = m as unknown as { timestamp?: unknown; message?: { timestamp?: unknown } };
  const at = toMillis(raw.timestamp ?? raw.message?.timestamp);
  return [{ role, text, ...(at !== undefined ? { at } : {}) }];
}

function extractText(message: unknown): string {
  if (typeof message === "string") return message.trim();
  if (!message || typeof message !== "object") return "";
  const content = (message as { content?: unknown }).content;
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .flatMap((block) => {
      if (typeof block === "string") return [block];
      if (block && typeof block === "object" && (block as { type?: unknown }).type === "text") {
        const text = (block as { text?: unknown }).text;
        return typeof text === "string" ? [text] : [];
      }
      return [];
    })
    .join("\n")
    .trim();
}
