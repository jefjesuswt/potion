# Tarea: pulido de UI en Compose (Android)

Implementa en Compose (`app/`) lo que piden estos contratos, para que Android quede a la par con GPUI. Otra tarea hace lo mismo en GPUI a la vez; tú no toques `gpui/`.

1. **Pipeline del tablero** (`docs/features/pipeline.md`, estados 10 a 14 y «Actividad de un paso»):
   - la tira ocupa todo el ancho de la tarjeta;
   - mantener pulsado un paso muestra su nombre y estado;
   - animación según la actividad del paso actual;
   - contorno, brillo y pastilla `card_needs_you` en las tarjetas que te necesitan;
   - el tablero no se rompe en el móvil (estado 14, versión móvil).
2. **Entorno en el pie del compositor** (`docs/features/pie-del-compositor.md`): en el móvil siempre la versión compacta (estado 5), con iconos de carpeta, rama y worktree a la izquierda del pie, y el nombre al mantener pulsado. En escritorio ancho (Compose Desktop), con texto.
3. **Versión del hub:** donde Ajustes → Hub muestre la versión, usa «Potion <potionVersion>» si viene (`docs/features/servicios-locales.md`).

## Reglas comunes
Antes de empezar, lee `CLAUDE.md`, `docs/decisions/0043-potion-ludica.md`, `docs/features/componentes.md` y los contratos de arriba.
- Usa y amplía los componentes compartidos (en GPUI `gpui/src/ui/kit/`, en Compose `app/ui/.../components/`). Si una animación sirve para más de un sitio (spinner, pulso, latido, pop, sacudida), va al kit como componente. Los tests `kit_rule_test` y `ComponentRuleTest` lo comprueban.
- Cada decisión de estado es una función pura con test: `step_activity`/`stepActivity`, «la tarjeta te necesita y por qué», `environment_label`. Añade también un test de vista por estado nuevo cuando el soporte de test lo permita.
- Archivos de 300 líneas como máximo; si uno crece, pártelo por responsabilidad. No subas límites ni añadas excepciones.
- Textos visibles nuevos en inglés, como el resto de la app.
- Añade tus líneas en `CHANGELOG.md`, bajo `## [Unreleased]` → `### Changed` (ya existe) o `### Added`.
- No toques `hub/`, `~/.potion`, ni el emulador, ni lances la app. No toques `app/androidApp/build.gradle.kts`, `potion-siguiente.md`, `VERSION` ni `scripts/`. No ejecutes `./gradlew --stop`: otra tarea compila a la vez.
- El hub ya está hecho en esta rama: `WorkspaceChanges.worktree` (opcional) y `welcome.potionVersion` (opcional). Añádelos a los modelos del protocolo de tu cliente.

Al terminar, haz commit en la rama actual (no hagas push) y resume qué hiciste por estado del contrato, qué reutilizaste y la salida real de las suites.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts && bun test scripts`
- `cd app && ./gradlew -q :shared:desktopTest :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin` (con `ANDROID_HOME=$HOME/Android/Sdk` si hace falta)
