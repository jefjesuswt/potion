# Feature: rutinas programadas

## Propósito
Permitir crear, editar, pausar, borrar y ejecutar manualmente rutinas programadas (diarias, semanales o por intervalo) que lanzan sesiones en un proyecto con una persona asignada, y consultar su historial de corridas.

## Archivos
- `hub/src/protocol/routines.ts` — mensajes `routines.list`, `routine.save`, `routine.delete`, `routine.run`, `routine.runs` y eventos `routine.changed` / `routine.removed`.
- `hub/src/store/routine-repository.ts`, `hub/src/routines/routine-schedule.ts` y `hub/src/routines/routine-service.ts` — persistencia SQLite (migración #7), cálculo `computeNextRun` y planificador.
- `hub/src/coordinator/hub-toolset.ts` — herramientas MCP `routines_list`, `routine_save`, `routine_delete`, `routine_run`.
- `app/shared/src/commonMain/kotlin/dev/potion/shared/protocol/Routine.kt` y `data/RoutineRepository.kt` — contrato y repositorio compartido (Android, Compose Desktop y GPUI).
- `app/ui/src/commonMain/kotlin/dev/potion/ui/routines/RoutinesScreen.kt`, `RoutineEditor.kt` y `RoutineRunsSection.kt` — lista, editor y corridas de rutinas en Compose Multiplatform (Android y escritorio).
- `gpui/src/ui/routines.rs`, `gpui/src/ui/routines_editor.rs`, `gpui/src/ui/routines_runs.rs` — lista, editor y corridas de rutinas en GPUI.
- Tests: `hub/test/routines.test.ts`, `app/shared/src/commonTest/kotlin/dev/potion/shared/RoutineRepositoryTest.kt`, `app/desktopApp/src/test/kotlin/dev/potion/desktop/RoutinesScreenTest.kt`, `gpui/src/ui/phase4_test.rs`.

## Datos de prueba
- Fixture en `protocol/examples/routines.json` (`rt-daily-audit` diaria 09:00 `success`, `rt-weekly-cleanup` semanal, `rt-interval-ping` por intervalo pausada con `lastStatus: "error"`).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Vacío | Abrir rutinas sin ninguna creada | `routines_empty` centrado con «Aún no hay rutinas» y una línea que explica qué es una rutina; botón `routine_new` en la cabecera |
| 2 | Lista con rutinas | Con 1+ rutinas guardadas | `routines_list`, fila `routine_item_<id>` con nombre, persona, horario (`daily`/`weekly`/`interval`), `nextRunAt`, toggle `routine_toggle_<id>` y botón `routine_run_<id>` |
| 3 | Pausada | Desactivar `routine_toggle_<id>` (`enabled = false`) | Indicador de pausada y `nextRunAt` vacío |
| 4 | Crear / editar | Tocar `routine_new` o una rutina existente | Formulario `routine_editor` (nombre, proyecto, persona, horario, prompt) que guarda con `routine.save` |
| 5 | Historial de corridas | Abrir historial de una rutina | `routine_runs_<id>` con estado (`running`/`success`/`error`), hora y título de la sesión (o fecha y hora si no tiene título) clicable para abrirla |
| 6 | Error | Fallo en `routine.save` o `routine.run` | `routines_error` con el detalle del hub |

## Fuera de alcance
- Expresiones cron arbitrarias (solo `daily`, `weekly`, `interval`).
- Ejecución retroactiva de corridas perdidas mientras el hub estuvo apagado.
