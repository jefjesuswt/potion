# Tarea: dejar el gate `invariants` en verde (partir archivos grandes)

Repo Potion. Lee primero `CLAUDE.md` (SRP, sin god classes, archivos de ~300 líneas como máximo) y `scripts/invariants.ts`.

## Objetivo
`bun scripts/invariants.ts` falla hoy en `main` por esto:
- archivos de más de 300 líneas:
  - `app/ui/.../routines/RoutineEditor.kt` (365) y `RoutinesScreen.kt` (355);
  - `gpui/src/i18n/es.rs` (396);
  - `gpui/src/state/app_state.rs` (305), `gpui/src/ui/shell.rs` (336) y `gpui/src/ui/shell_phase4_more_actions.rs` (383);
  - `hub/src/app.ts` (364) y `hub/src/coordinator/hub-toolset.ts` (308);
- `docs/features/componentes.md` no tiene la sección `## Estados esperados`.

**Parte cada archivo por responsabilidad**, sin cambiar comportamiento:
- **es.rs:** reparte las tablas de traducción en módulos (`i18n/es/*.rs`), manteniendo `lookup`.
- **shell_phase4_more_actions.rs:** separa los `impl` por host (Memory, Settings, Knowledge…).
- **hub-toolset.ts:** separa las herramientas por grupo (sesiones, tablero, memoria, rutinas, búsqueda) en módulos, como ya está `HubToolset`.
- **app.ts:** separa la composición del hub en funciones que construyen cada parte.
- **RoutineEditor y RoutinesScreen:** saca subcomponentes.
- **componentes.md:** añade la sección `## Estados esperados`, con una tabla en el formato del resto de mapas (mira `checkFeatureMapDocs` y otro mapa como ejemplo), sobre qué debe pasar si se dibuja un componente a mano (el test de reglas falla).

**No subas el límite ni añadas excepciones** a `OVERSIZED` ni a ningún otro sitio.

## Reglas
- Cambio de estructura, no de comportamiento: ningún test cambia su expectativa.
- No hagas commits ni cambies de rama.
- No lances la app.
- Al terminar con Gradle, ejecuta `./gradlew --stop`.

## Hecho cuando
1. `bun scripts/invariants.ts && bun test scripts` pasa en verde.
2. También pasan `cd hub && bun test && bunx tsc --noEmit -p .`, `cd gpui && cargo test` y `cargo build` sin avisos, y `cd app && ./gradlew -q :shared:desktopTest :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin`.
3. Resumen corto al final: cómo partiste cada archivo y la línea real de cada suite.
