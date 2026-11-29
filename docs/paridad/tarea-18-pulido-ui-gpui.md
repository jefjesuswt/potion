# Tarea: pulido de UI en GPUI

Implementa en el cliente de escritorio GPUI (`gpui/`) lo que piden estos contratos. El usuario lo pidió tras ver capturas reales.

1. **Menús de la barra lateral** (`docs/features/gpui-shell.md`, «Menús de la barra lateral»):
   - el menú «+» se abre pegado al botón;
   - el menú del pie es una lista que se despliega desde el propio botón «Menu», con su mismo ancho, en vez de un popover flotante.
2. **Pipeline del tablero** (`docs/features/pipeline.md`, estados 10 a 14 y «Actividad de un paso»):
   - la tira ocupa todo el ancho;
   - tooltip por paso;
   - animación según la actividad del paso actual;
   - contorno, brillo y pastilla en las tarjetas que te necesitan;
   - tablero usable en ventanas pequeñas (900×700 y 1100×800, con y sin detalle abierto).
3. **Emparejar** (`docs/features/servicios-locales.md`, «Emparejar un dispositivo (GPUI)»):
   - QR a la izquierda y los datos a su derecha;
   - pedir un PIN nuevo al reconectar con el hub y al caducar. Hoy, tras «Restart», sigue mostrando el PIN del hub anterior, que responde 401;
   - mostrar «Potion <versión>» en la fila del hub.
4. **Entorno en el pie del compositor** (`docs/features/pie-del-compositor.md`, estados 1 a 6): carpeta, rama y worktree a la izquierda, debajo del compositor; solo iconos cuando no cabe.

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
- `cd gpui && cargo test && cargo build` (sin warnings nuevos)
