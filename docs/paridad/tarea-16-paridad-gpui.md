# Tarea: paridad de GPUI con Compose

GPUI (`gpui/src/ui/`) no tiene aún algunas cosas que Compose sí tiene. Para cada punto, **primero comprueba qué falta de verdad**: lee el contrato en `docs/features/` y cómo lo hace Compose en `app/ui/src/commonMain/kotlin/dev/potion/ui/`. Luego impleméntalo en GPUI con las mismas peticiones del hub.

1. **Nueva sesión con selector de carpeta.** Al crear un chat, poder elegir la carpeta del proyecto (la sesión trabaja ahí): un diálogo nativo de carpeta (GPUI tiene `prompt_for_paths`) más la lista de proyectos recientes. Mira cómo lo hace Compose y qué acepta el hub al crear la sesión.
2. **Acciones del tablero.** Las acciones sobre una tarjeta que Compose permite y GPUI no: mover de columna, asignar, archivar, lanzar gates o la review, etc. Compara las dos pantallas de tablero y su contrato (`docs/features/pipeline.md` y relacionados), y cubre lo que falte.
3. **Visor de evidencia.** En el detalle de una tarjeta, ver su evidencia (capturas, logs de gates como `gates-passed-*.log` y `gates-failed-*.log`) como lo hace Compose (`app/ui/.../evidence/`): las imágenes en grande y los logs como texto con scroll.
4. **QR de emparejamiento.** Comprueba que el QR de Ajustes → Hub se escanea con la app Android, es decir, que codifica lo mismo que espera `app/ui/.../pairing/`. Si ya es correcto, dilo.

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
