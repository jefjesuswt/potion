# Tarea: página Rutinas en Compose

Repo Potion. El cliente Compose Multiplatform está en `app/` y sirve a Android y al escritorio antiguo. Lee primero `CLAUDE.md`, `docs/features/rutinas.md` (es el contrato) y `docs/features/componentes.md`.

## Objetivo
GPUI ya tiene una página **Routines**; Compose no. Hay que añadirla con el mismo comportamiento:
- lista de rutinas (nombre, persona, horario, próxima ejecución, último estado);
- interruptor para activar o desactivar cada rutina;
- «Run now»;
- historial de ejecuciones;
- crear y editar una rutina (nombre, persona, carpeta, prompt y horario diario, semanal o cada N minutos);
- borrar una rutina;
- estado vacío «No routines yet» con el botón «New routine».

Referencias en GPUI: `gpui/src/ui/routines.rs`, `routines_editor.rs` y `routines_runs.rs`. Fíjate en los ids de prueba (`routine_*`) y en los textos, y usa los mismos.

## Dónde
- **Datos:** `app/shared/.../data/RoutineRepository.kt` ya tiene `routines`, `refresh`, `save`, `delete`, `runNow` y `runs`. Comprueba si `PotionGraph` lo expone; si no, añádelo como los demás repositorios.
- **Navegación:** añade `Routines("Routines", <icono de reloj>)` a `NavItem`, en `app/ui/.../app/SidebarNav.kt`, después de Permissions. Si `PotionIcons` no tiene un icono de reloj, añádelo siguiendo el patrón de `components/Icons.kt`. Haz que la ruta se dibuje donde se resuelven las demás (`PotionApp.kt` / `NavScreen`).
- **Pantallas:** van en `app/ui/.../routines/`, un archivo por responsabilidad: lista, editor y ejecuciones. Usa solo componentes de `components/`: `ListRow`, `InsetCard`, `StatusPill`, `EmptyState`, `PrimaryPill`/`SecondaryPill`, `LabeledField`, `SegmentChip`, `PotionSheet` en móvil y `ScreenHeader`. Si un componente se dibuja a mano, `ComponentRuleTest` falla.
- **Móvil:** la página se abre igual que Board en `MobileHome` (añade la entrada donde estén las demás secciones).

## Reglas
- No toques `gpui/`, `hub/` ni el protocolo.
- No hagas commits ni cambies de rama.
- No uses el emulador ni adb.
- Al terminar con Gradle, ejecuta `./gradlew --stop`, nunca `--no-daemon`.

## Hecho cuando
1. `app/desktopApp/src/test/.../RoutinesScreenTest.kt`, con `runComposeUiTest` y un `HubApi` falso como en `StopActionsTest.kt`, comprueba:
   - la lista vacía muestra «No routines yet»;
   - con una rutina, se ven su nombre y el interruptor;
   - «Run now» envía `routine.run`;
   - guardar desde el editor envía `routine.save` con los campos;
   - borrar envía `routine.delete`.
2. Pasa `cd app && ./gradlew -q :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin`. `DesktopParityTest` también tiene que pasar; si exige un `when` exhaustivo sobre `NavItem`, añade la rama que falte.
3. Actualiza `docs/features/rutinas.md` para indicar que Compose también lo cumple.
4. Resumen corto al final: archivos, tests y la línea real de Gradle.
