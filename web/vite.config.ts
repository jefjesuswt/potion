import { defineConfig } from "vite";

export default defineConfig({
  // Base absoluta: el hub sirve la web con fallback SPA en /board, /session/:id,
  // /card/:id; con "./" los assets se resolverían relativos a la ruta profunda.
  base: "/",
  build: { outDir: "dist", emptyOutDir: true },
  esbuild: { jsx: "automatic" },
  server: { port: 5173 },
});
