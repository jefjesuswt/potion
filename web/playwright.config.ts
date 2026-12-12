import { defineConfig } from "@playwright/test";

// E2E contra un hub de prueba real (lo levanta cada spec en `e2e/*.spec.ts`
// con un POTION_HOME temporal y POTION_WEB_DIR=web/dist).
export default defineConfig({
  testDir: "./e2e",
  // La máquina compartida puede tardar en cargar fuentes y capturas; 4 min.
  timeout: 240_000,
  // Un reintento cubre los arranques lentos de la máquina compartida sin ocultar fallos reales.
  retries: 1,
  workers: 1,
  reporter: "list",
  use: { headless: true },
});
