# Feature: rutinas programadas

## Propósito
Programar trabajo para una persona y saber, de un vistazo, cuándo corre, qué hace, qué puede tocar y cómo le fue. Una rutina corre sin nadie delante, así que la tarjeta deja claro qué tiene permitido. Referencia de producto: el cron de Hermes Agent (horario cron con zona horaria, corridas perdidas, herramientas acotadas y el último resultado separado de la próxima ejecución).

## Archivos
- `hub/src/protocol/routines.ts` — mensajes `routines.list`, `routine.save`, `routine.delete`, `routine.run`, `routine.runs` y eventos `routine.changed` / `routine.removed`.
- `hub/src/store/routine-repository.ts`, `hub/src/routines/routine-schedule.ts` y `hub/src/routines/routine-service.ts` — persistencia SQLite (migración #7), cálculo `computeNextRun` y planificador.
- `hub/src/coordinator/hub-toolset.ts` — herramientas MCP `routines_list`, `routine_save`, `routine_delete`, `routine_run`.
- `app/shared/src/commonMain/kotlin/dev/potion/shared/protocol/Routine.kt` y `data/RoutineRepository.kt` — contrato y repositorio compartido (Android, Compose Desktop y GPUI).
- `app/ui/src/commonMain/kotlin/dev/potion/ui/routines/`: `RoutinesScreen.kt` (lista), `RoutineCard.kt` y `RoutineCardParts.kt` (tarjeta), `RoutineText.kt` (textos puros: horario, cron, estado, próxima y última corrida), `RoutineForm.kt` (campos y validación del editor), `RoutineEditor.kt`, `RoutineScheduleSection.kt` y `RoutineAccessSection.kt` (editor por secciones), `RoutineRunsSection.kt` (historial) y `LocalClock.kt` (hora local, `expect`/`actual`).
- `web/src/routines/`: `RoutinesScreen.tsx` (ruta `/routines`), `RoutineCard.tsx`, `RoutineRuns.tsx`, `RoutineEditor.tsx`, `Controls.tsx`, `routineText.ts` (textos, igual que `RoutineText.kt`), `routineForm.ts` (campos y validación), `cronPreview.ts` (3 próximas del cron en vivo), `store.ts` y `routines.css`. Botón `home_routines` en la portada y `nav_routines` en la barra lateral.
- `gpui/src/ui/routines.rs`, `gpui/src/ui/routines_editor.rs`, `gpui/src/ui/routines_runs.rs` — lista, editor y corridas de rutinas en GPUI.
- Tests: `web/src/routines/routines.test.tsx`, `web/e2e/visual-j7.spec.ts` (datos en `web/e2e/visual/routines-seed.ts`), `hub/test/routines.test.ts`, `hub/test/routines-v2.test.ts`, `app/shared/src/commonTest/kotlin/dev/potion/shared/RoutineRepositoryTest.kt`, `app/ui/src/commonTest/kotlin/dev/potion/ui/RoutineTextTest.kt`, `app/desktopApp/src/test/kotlin/dev/potion/desktop/RoutinesScreenTest.kt`, `gpui/src/ui/personas_routines_memory_test.rs`, `gpui/src/ui/routine_text_test.rs`.

## Datos de prueba
- Fixture en `protocol/examples/routines.json` (`rt-daily-audit` diaria 09:00 `success`, `rt-weekly-cleanup` semanal, `rt-interval-ping` por intervalo pausada con `lastStatus: "error"`, y `rt-cron-repo` v2: cron con zona, comandos permitidos, `skip`, `always` y dos errores seguidos).

## Modelo (protocolo 0.30.0)
- **`schedule`:** `daily`, `weekly`, `interval`, `cron` (5 campos: `0 9 * * 1-5`) o `once` (un instante). Además, `timezone` (IANA) o null, que significa la del hub.
- **`access`:** `{ edits, web, commands[] }`. Leer y buscar, siempre. Editar y la web, si están activados. Comandos, solo los de la lista: la orden exacta o seguida de argumentos, nunca encadenada ni con redirecciones. El resto se rechaza solo, con el motivo en la sesión.
- **`missedRuns`:** `run_once` (corre una vez al volver el hub) o `skip` (se anota como `missed`).
- **`notify`:** `always`, `on_failure` (por defecto) o `never`. Se avisa con un `notice`.
- **Estadísticas que calcula el hub:**
  - `recent`: estados de las 10 últimas corridas, la más reciente primero;
  - `failureStreak`;
  - `lastSummary`;
  - `lastDurationMs`.
- **Estado de la tarjeta** (lo calcula el cliente):
  - `Running` si `lastStatus = running`;
  - `Paused` si `enabled = false`;
  - `Overdue` si `nextRunAt` venció hace más de 15 min;
  - `Failing` si `failureStreak ≥ 2`;
  - `Done` si es `once`, ya corrió y no tiene próxima.

  Si no es ninguno de esos, no se muestra pastilla: el interruptor ya dice que está activa.

## La tarjeta (`routine_item_<id>`)
1. **Cabecera:** mascota de la persona, nombre, debajo «Kai · Worker · demo-app» (o «No environment»), la pastilla de estado si aplica y el interruptor `routine_toggle_<id>`. El interruptor va alineado con el nombre y sin texto «On».
2. **Schedule** (`routine_schedule_<id>`), en lenguaje natural:
   - «Weekdays at 09:00», «Every Friday at 17:30», «Every 2 hours», «Once on Dec 4 at 10:00»;
   - debajo, en monoespaciada, el cron equivalente y la zona («0 9 * * 1-5 · America/Caracas»);
   - y «Next in 2 h», «Next tomorrow at 09:00», «Next Fri at 17:30», «Overdue since 09:00» o «No next run». Con zona horaria propia, la próxima va en la hora del dispositivo y lo dice («· your time»).
3. **Trigger** (`routine_trigger_<id>`): «On schedule, or by hand», «Missed runs: run once on wake» o «skip», y «Result: notify on failure», «always notify» o «no notification».
4. **Does** (`routine_prompt_<id>`): el prompt, en hasta 3 líneas.
5. **Can run without asking** (`routine_access_<id>`): chips con cada comando (monoespaciado), «Read files» siempre, «Edits files» o «No edits», y «Web» si está activada.
6. **Pie** (`routine_footer_<id>`):
   - `routine_recent_<id>`: 10 barritas (verde éxito, rojo error, gris perdida o interrumpida, azul animada en marcha), con su tooltip;
   - «Last run 14 h ago · 42 s · "2 minor bumps, nothing risky"»;
   - botones «Run now» (`routine_run_<id>`), «Edit» (`routine_edit_<id>`) e historial (`routine_runs_<id>`).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Vacío | Sin rutinas | `routines_empty`: «Schedule work for your team», una línea con un ejemplo y «New routine» |
| 2 | Lista | 1 o más rutinas | `routines_list` con una tarjeta por rutina, como se describe arriba. En escritorio, rejilla de 2 columnas si caben; en móvil, una. |
| 3 | Pausada | Apagar el interruptor | Pastilla «Paused», tarjeta atenuada y «No next run» |
| 4 | En marcha | «Run now» | Pastilla «Running», barrita azul animada y la mascota en actividad |
| 5 | Fallando | 2 errores seguidos | Pastilla «Failing» (roja) y el resumen del error en el pie |
| 6 | Vencida | Hub apagado más de 15 min a su hora | Pastilla «Overdue» y «Overdue since …» |
| 7 | Editor | «New routine» o «Edit» | `routine_editor`, sin interruptor de activa (una rutina nueva nace activa y se pausa desde su tarjeta), con secciones en este orden: **Basics** (nombre, persona, carpeta); **Schedule** (pestañas Daily, Weekly, Interval, Cron y Once; con Cron, el campo y la vista previa de las 3 próximas en vivo; zona horaria con la del hub por defecto); **What it does** (prompt); **Access** (interruptores Edits y Web, y la lista de comandos con añadir y quitar); **Missed runs y Result**. «Save» con el error del hub si el cron o la zona no valen; una zona mal escrita avisa aparte (`routine_timezone_warning`, «Unknown time zone…»), no como cron inválido. «Delete» pide confirmar (`routine_delete_confirm` «Delete routine» / `routine_delete_keep` «Keep»). |
| 8 | Historial | Botón de historial | `routine_runs_<id>`: corridas con estado, disparador (schedule o manual), hora, duración y resumen. Las `missed` también salen. Al pulsar una, se abre su sesión. |
| 9 | Error | Falla `routine.save` o `routine.run` | `routines_error` con el mensaje del hub |

## Fuera de alcance
- Disparadores por evento (al mover una tarjeta, al hacer push): más adelante.
- Recuperar todas las corridas perdidas: como mucho corre una al volver (`run_once`).
