import { defineConfig } from "@playwright/test";

// E2E contra un hub de prueba real (lo levanta cada spec en `e2e/*.spec.ts`
// con un POTION_HOME temporal y POTION_WEB_DIR=web/dist).
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  retries: 0,
  workers: 1,
  reporter: "list",
  use: { headless: true },
});
