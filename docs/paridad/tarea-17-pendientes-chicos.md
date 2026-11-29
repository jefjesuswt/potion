# Tarea: tres pendientes chicos de la UI (Compose y GPUI)

Vistos en la app real. Para cada uno, busca la causa antes de cambiar nada.

1. **Compose (Android), la pista de la barra de memoria desaparece** cuando la fila de la persona está resaltada (desplegada o pulsada) en Ajustes → Knowledge: la pista y el fondo de la fila tienen el mismo color. GPUI ya lo arregló (busca en `gpui/src/ui/kit/` el color de pista de `progress`). Usa en Compose un color de pista que contraste en los dos estados, en el componente compartido de barra de progreso de `app/ui/.../components/` (créalo ahí si la barra está hecha a mano dentro de `settings/`).
2. **Compose, Ajustes tarda ~2 s en abrir** en el emulador (logcat: «Skipped 207 frames»). Busca qué trabajo pesado se hace al componer la pantalla de Ajustes o al navegar a ella (lecturas de disco, parseo, peticiones al hub esperadas en el hilo principal, listas sin `LazyColumn`, `remember` que falta y recalcula en cada recomposición…). Arregla la causa que encuentres, moviéndola fuera del hilo principal o haciéndola perezosa. En tu resumen explica qué era y por qué crees que era eso. No midas en el emulador: lo mediré yo.
3. **GPUI, el menú «+» de la barra lateral no se cierra al hacer clic fuera.** Solo se cierra eligiendo una opción. Haz que se cierre con un clic fuera y con Escape, como los demás menús/popovers de la app (busca cómo lo hacen otros en `gpui/src/ui/`, y si hay un patrón repetido, sácalo a `kit/`).

## Reglas comunes
Antes de empezar, lee `CLAUDE.md`, `docs/features/componentes.md` y el contrato `docs/features/*.md` de cada cosa que toques.
- Usa los componentes compartidos: en GPUI `gpui/src/ui/kit/`, en Compose `app/ui/.../components/`. Los tests `kit_rule_test` y `ComponentRuleTest` lo comprueban.
- En GPUI, todo texto visible pasa por `tr()`, con su traducción en `gpui/src/i18n/es/`.
- Archivos de 300 líneas como máximo. No subas límites ni añadas excepciones.
- Cada arreglo lleva un test que falle sin él, cuando se pueda testear. Si un estado cambia lo que se ve, actualiza su `docs/features/<feature>.md`.
- Añade una línea por arreglo en `CHANGELOG.md`, bajo `## [Unreleased]` → `### Fixed`.
- No toques `~/.potion`, ni el emulador, ni lances la app. No toques `app/androidApp/build.gradle.kts`, `potion-siguiente.md`, `VERSION` ni `scripts/`.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts && bun test scripts`
- Si tocaste GPUI: `cd gpui && cargo test && cargo build` (sin warnings nuevos)
- Si tocaste Compose: `cd app && ./gradlew -q :shared:desktopTest :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin` (no ejecutes `./gradlew --stop`: otra tarea puede estar compilando a la vez)

Al terminar, haz commit en la rama actual (no hagas push) y resume qué cambiaste en cada punto, qué reutilizaste y la salida real de las suites.
