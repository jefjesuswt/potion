import { defineConfig } from "@playwright/test";

// E2E contra un hub de prueba real (lo levanta cada spec en `e2e/*.spec.ts`
// con un POTION_HOME temporal y POTION_WEB_DIR=web/dist).
export default defineConfig({
  testDir: "./e2e",
  // visual-pass recorre muchas capturas; con la máquina cargada 120 s se queda corto.
  timeout: 240_000,
  // Un fallo por carrera bajo carga no debe tumbar el gate: un reintento limpio.
  retries: 1,
  workers: 1,
  reporter: "list",
  // El hub de prueba compite con los demás gates; 5 s por defecto se queda corto
  // en una máquina cargada (app_shell/screen_back a veces tardan). La aserción
  // sigue siendo la misma, solo espera más.
  expect: { timeout: 15_000 },
  use: { headless: true },
});
