import { mkdirSync } from "node:fs";
import { hostname } from "node:os";
import { ConfigError, loadConfig } from "./config/config.ts";
import { TokenStore } from "./api/token-store.ts";
import { ClaudeRuntime } from "./runtime/claude/claude-runtime.ts";
import { createHub } from "./app.ts";
import { nodeConfigPath, pairWithMain, parseNodePairArgs } from "./nodes/node-pairing.ts";
import { DEFAULT_TITLE_MODELS } from "./sessions/session-titler.ts";
import { findExecutable } from "./shared/find-executable.ts";
import { NtfyNotifier } from "./push/ntfy-notifier.ts";
import { AgyRuntime } from "./runtime/agy/agy-runtime.ts";
import { OpencodeRuntime } from "./runtime/opencode/opencode-runtime.ts";
import type { AgentRuntime } from "./runtime/agent-runtime.ts";
import { buildPairingUri, renderTerminalQr, resolveReachableHttpUrl } from "./pairing/pairing-url.ts";
import { buildLabel } from "./deploy/build-info.ts";

// `potion-hub --version`: lo usa scripts/deploy.ts para comprobar que el binario nuevo arranca.
if (process.argv.includes("--version")) {
  console.log(buildLabel());
  process.exit(0);
}

// `potion-hub --help`: sin esta salida temprana el proceso cargaba la config, corría el mantenimiento de
// arranque (que marca huérfanas TODAS las sesiones locales de la BD compartida) y moría al no poder
// escuchar en el puerto del hub que ya estaba vivo, dejando la BD y la memoria del hub desalineadas.
if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`Uso: potion-hub [--version] [--help]
       potion-hub node pair <ws://principal/ws> <PIN> [--name <nombre>]`);
  process.exit(0);
}

const config = (() => {
  try {
    return loadConfig();
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    console.error(`Configuración inválida: ${err.message}`);
    process.exit(1);
  }
})();

// Subcomando CLI: `potion-hub node pair <ws://principal/ws> <PIN> [--name laptop]`
try {
  const pairArgs = parseNodePairArgs(process.argv.slice(2), hostname());
  if (pairArgs) {
    const saved = await pairWithMain({ ...pairArgs, home: config.home });
    console.log(`Nodo "${saved.name}" emparejado (${saved.nodeId}). Guardado en ${nodeConfigPath(config.home)}`);
    process.exit(0);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}

mkdirSync(config.personasDir, { recursive: true });

const executable = config.claudeExecutable ?? findExecutable("claude");
const opencode = config.opencodeExecutable ?? Bun.which("opencode");
const agy = config.agyExecutable ?? Bun.which("agy");
const extraRuntimes: Record<string, AgentRuntime> = {};
if (opencode) extraRuntimes.opencode = new OpencodeRuntime({ executable: opencode });
if (agy) extraRuntimes.agy = new AgyRuntime({ executable: agy });

const tokens = TokenStore.loadOrCreate(config.tokenPath);
let shuttingDown = false;
const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("Cerrando hub…");
  await hub.close();
  process.exit(0);
};
/** `hub.restart` (0050): sale con 75 para que systemd (`Restart=on-failure`) lo vuelva a levantar. */
const restart = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("Reiniciando hub…");
  await hub.close();
  process.exit(75);
};
const hub = createHub({
  ...config,
  opencodeExecutable: opencode ?? undefined,
  runtime: new ClaudeRuntime({ executable, settingSources: ["user", "project", "local"] }),
  extraRuntimes,
  tokens,
  titleModels: DEFAULT_TITLE_MODELS,
  onShutdown: () => void shutdown(),
  onRestart: () => void restart(),
  push: {
    notifier:
      config.push?.ntfyUrl && config.push?.topic
        ? new NtfyNotifier({ serverUrl: config.push.ntfyUrl, topic: config.push.topic, accessToken: config.push.accessToken })
        : undefined,
    secret: TokenStore.loadOrCreate(config.pushSecretPath).token,
    hubUrl: resolveReachableHttpUrl({ host: config.host, port: config.port, pushHubUrl: config.push?.hubUrl }),
    detail: config.push?.detail ?? "minimal",
    transport: config.push?.ntfyUrl && config.push?.topic ? "websocket+ntfy" : "websocket",
  },
});

console.log(`Potion hub escuchando en ${hub.url} · ${buildLabel()}`);
console.log(`Personas: ${config.personasDir} · token: ${config.tokenPath}`);
console.log(
  `Runtimes: claude${opencode ? ` · opencode (${opencode})` : " (opencode not found)"}${agy ? ` · agy (${agy})` : " (agy not found)"}`,
);
console.log(
  `Push: websocket${config.push?.ntfyUrl ? ` + ntfy ${config.push.ntfyUrl}` : ""} (detalle: ${config.push?.detail ?? "minimal"})`,
);

if (hub.nodeMode && hub.nodeConfig) {
  console.log(`Modo nodo: "${hub.nodeConfig.name}" (${hub.nodeConfig.nodeId}) → ${hub.nodeConfig.main}`);
} else {
  const pairing = hub.createPairing();
  const qr = await renderTerminalQr(buildPairingUri(pairing.wsUrl, tokens.token));
  console.log(`\nEmparejar dispositivo (escanea el QR o usa URL + PIN):\n${qr}WS:  ${pairing.wsUrl}\nPIN: ${pairing.pin} (válido 5 min)`);
  if (pairing.isLocalOnly) {
    console.log(`Nota: el hub escucha solo en 127.0.0.1; para conectar el móvil por red pon host: 0.0.0.0 en ${config.home}/config.yaml (o usa adb reverse tcp:${config.port} tcp:${config.port}).`);
  }
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
