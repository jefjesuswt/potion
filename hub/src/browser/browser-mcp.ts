/** Un servidor MCP externo por stdio, tal como lo lanza el runtime del agente. */
export type StdioMcp = { command: string; args: string[] };

/** Nombre del servidor en la sesión: Claude ve las herramientas como `mcp__browser__<nombre>`. */
export const BROWSER_MCP = "browser";
/** Entrada de `hubTools` del rol que da el navegador compartido (no es una herramienta del hub). */
export const BROWSER_TOOL = "browser";

/** El navegador en el mapa de capacidades (0051 §1): grupo y pista junto al MCP, no en el prompt a mano. */
export const BROWSER_CAPABILITY = { name: BROWSER_TOOL, group: "usuario", hint: "navegador compartido" } as const;
/** Versión fijada: probada con el hub; subirla a mano tras probar. */
const CHROME_DEVTOOLS_MCP = "chrome-devtools-mcp@1.14.0";

/**
 * chrome-devtools-mcp conectado al Chromium del proyecto (`--browserUrl`): navegar, clic, escribir,
 * snapshot, capturas, consola y red sin herramientas propias. Conecta en la primera llamada, así que
 * basta con que el navegador esté arrancando cuando empieza la sesión. Sin telemetría ni avisos de uso.
 */
export function browserMcp(cdpUrl: string, command = process.env.POTION_BROWSER_MCP): StdioMcp {
  const flags = ["--browserUrl", cdpUrl, "--no-usage-statistics", "--no-performance-crux"];
  if (command) return { command, args: flags };
  return { command: "npx", args: ["-y", CHROME_DEVTOOLS_MCP, ...flags] };
}

/** Lo que se añade al prompt cuando la sesión tiene el navegador. */
export const BROWSER_PROMPT =
  "# Navegador compartido\nTienes un navegador (herramientas mcp__browser__*) que el usuario ve en vivo en Potion y en el que también puede hacer clic y escribir. Úsalo para navegar, probar páginas y las apps del proyecto. Para enseñar una página HTML tuya, publícala con artifact_publish y ábrela con navigate_page en la URL que devuelve.";
