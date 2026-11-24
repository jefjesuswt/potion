import { mkdirSync } from "node:fs";
import { ConfigError, loadConfig } from "./config/config.ts";
import { TokenStore } from "./api/token-store.ts";
import { ClaudeRuntime } from "./runtime/claude/claude-runtime.ts";
import { createHub } from "./app.ts";
import { findExecutable } from "./shared/find-executable.ts";
import { NtfyNotifier } from "./push/ntfy-notifier.ts";
import { AgyRuntime } from "./runtime/agy/agy-runtime.ts";
import { OpencodeRuntime } from "./runtime/opencode/opencode-runtime.ts";
import type { AgentRuntime } from "./runtime/agent-runtime.ts";

const config = (() => {
  try {
    return loadConfig();
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    console.error(`Configuración inválida: ${err.message}`);
    process.exit(1);
  }
})();
mkdirSync(config.personasDir, { recursive: true });

const executable = config.claudeExecutable ?? findExecutable("claude");
const opencode = config.opencodeExecutable ?? Bun.which("opencode");
const agy = config.agyExecutable ?? Bun.which("agy");
const extraRuntimes: Record<string, AgentRuntime> = {};
if (opencode) extraRuntimes.opencode = new OpencodeRuntime({ executable: opencode });
if (agy) extraRuntimes.agy = new AgyRuntime({ executable: agy });

const hub = createHub({
  ...config,
  runtime: new ClaudeRuntime({ executable, settingSources: ["user", "project", "local"] }),
  extraRuntimes,
  tokens: TokenStore.loadOrCreate(config.tokenPath),
  push: config.push && {
    notifier: new NtfyNotifier({ serverUrl: config.push.ntfyUrl, topic: config.push.topic, accessToken: config.push.accessToken }),
    secret: TokenStore.loadOrCreate(config.pushSecretPath).token,
    hubUrl: config.push.hubUrl,
    detail: config.push.detail,
  },
});

console.log(`Potion hub escuchando en ${hub.url}`);
console.log(`Personas: ${config.personasDir} · token: ${config.tokenPath}`);
console.log(
  `Runtimes: claude${opencode ? ` · opencode (${opencode})` : " (opencode no encontrado)"}${agy ? ` · agy (${agy})` : " (agy no encontrado)"}`,
);
console.log(config.push ? `Push: ntfy ${config.push.ntfyUrl} (detalle: ${config.push.detail})` : "Push: desactivado (añade push: a config.yaml)");

const shutdown = async () => {
  console.log("Cerrando hub…");
  await hub.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
