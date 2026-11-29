# Tarea: paridad de Compose (Android) con GPUI

Compose se quedó atrás en algunas pantallas que GPUI ya tiene. Para cada punto, **primero comprueba qué falta de verdad** leyendo el contrato y el código de los dos clientes. Luego implementa en Compose lo que falte (`app/ui/src/commonMain/kotlin/dev/potion/ui/`).

1. **Knowledge** (`docs/features/conocimiento.md`). En Ajustes, una sección con:
   - USER.md (hoy Android solo tiene este cuadro);
   - la **memoria por persona**, con una fila por persona, barra de uso con `memoryChars` y, al tocarla, el editor de su MEMORY.md con «Save»;
   - los **aprendizajes por revisar**, con propuestas pendientes, aprobar o rechazar, «Find learnings» y el aviso «Replaces N lines» si la propuesta compacta.
   Cumple los 5 estados del contrato y sus test tags. GPUI lo tiene en `gpui/src/ui/settings_knowledge.rs` y `knowledge*`. Usa las mismas peticiones del hub.
2. **Navegador: botón Forward** (`docs/features/browser.md`, estado 1). Comprueba si la barra del navegador de Compose tiene `browser_back`, `browser_forward`, `browser_reload` y `browser_url`, y añade lo que falte.
3. **Tema.** Comprueba que Ajustes → General → Tema (System, Light, Dark) funciona en Android y se guarda. Si ya funciona, dilo y no lo toques.

## Reglas comunes
Antes de empezar, lee `CLAUDE.md`, `docs/features/componentes.md` y el contrato `docs/features/*.md` de cada cosa que toques.
- Usa los componentes compartidos: en GPUI `gpui/src/ui/kit/`, en Compose `app/ui/.../components/`. Los tests `kit_rule_test` y `ComponentRuleTest` lo comprueban.
- En GPUI, todo texto visible pasa por `tr()`, con su traducción en `gpui/src/i18n/es/`.
- Archivos de 300 líneas como máximo. No subas límites ni añadas excepciones.
- Cada arreglo lleva un test que falle sin él, cuando se pueda testear (lógica, estado o vista con el soporte de test). Si un estado nuevo cambia lo que se ve, actualiza su `docs/features/<feature>.md`.
- No toques `~/.potion`, ni el emulador, ni lances la app. No toques `app/androidApp/build.gradle.kts` ni `potion-siguiente.md`.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts && bun test scripts`
- Si tocaste GPUI: `cd gpui && cargo test && cargo build` (sin warnings nuevos)
- Si tocaste Compose: `cd app && ./gradlew -q :shared:desktopTest :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin` (no ejecutes `./gradlew --stop`: otra tarea puede estar compilando a la vez)
- Si tocaste el hub: `cd hub && bun test && bunx tsc --noEmit -p .`

Al terminar, resume qué cambiaste en cada punto, qué reutilizaste y la salida real de las suites. Si un punto ya estaba resuelto o no lo pudiste reproducir, dilo.
