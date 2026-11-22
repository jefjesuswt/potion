import { mkdirSync } from "node:fs";
import { loadConfig } from "./config/config.ts";
import { TokenStore } from "./api/token-store.ts";
import { ClaudeRuntime } from "./runtime/claude/claude-runtime.ts";
import { createHub } from "./app.ts";
import { findExecutable } from "./shared/find-executable.ts";

const config = loadConfig();
mkdirSync(config.personasDir, { recursive: true });

const executable = config.claudeExecutable ?? findExecutable("claude");
const hub = createHub({
  ...config,
  runtime: new ClaudeRuntime({ executable, settingSources: ["user", "project", "local"] }),
  tokens: TokenStore.loadOrCreate(config.tokenPath),
});

console.log(`Potion hub escuchando en ${hub.url}`);
console.log(`Personas: ${config.personasDir} · token: ${config.tokenPath}`);

const shutdown = async () => {
  console.log("Cerrando hub…");
  await hub.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
