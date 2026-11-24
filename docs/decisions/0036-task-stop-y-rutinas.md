# 0036 — `task.stop` y Rutinas programadas en el hub

- **Fecha**: 2026-11-24
- **Estado**: aceptado (protocolo, hub y capa `shared` de Kotlin; la UI de escritorio queda para GPUI)

## Contexto
Quedaban dos piezas pendientes del backend:
1. Detener una tarea en segundo plano de Claude desde la app (`0032`: el SDK ya implementa `stopTask(taskId)`).
2. Un scheduler de rutinas por persona (`design/DIRECTION.md` §2 y §7) con historial de corridas y herramientas para el coordinador.

## Decisión

### 1. Detener tareas (`task.stop`)
- `RuntimeCallbacks.onTask` recibe un tercer callback opcional `stop?: () => Promise<void>`; `ClaudeRuntime` pasa `() => q.stopTask(task.taskId)`.
- `BackgroundTasks.stop(sessionId, taskId)` es idempotente si la tarea ya terminó, exige el callback para tareas en curso y emite `task.changed` con `status: "stopped"`.
- El mensaje `task.stop` exige actor humano (`humanOnly`), igual que `terminal.*`.

### 2. Rutinas (`0.23.0`)
- **Protocolo (`hub/src/protocol/routine.ts`)**: `RoutineSchedule` (`daily`, `weekly`, `interval` en minutos), `Routine`, `RoutineRun` y mensajes `routines.list`, `routine.save`, `routine.delete`, `routine.run`, `routine.runs`; eventos `routine.changed` y `routine.deleted`.
- **Persistencia (`hub/src/store/database.ts`, `RoutineRepository`)**: migración SQLite #7 (`routines` + `routine_runs`).
- **Scheduler (`RoutineService`, `routine-schedule.ts`)**:
  - `computeNextRun` calcula la próxima ejecución en hora local del equipo del hub.
  - Comprueba cada 30 s qué rutinas habilitadas tienen `nextRunAt <= now`, evita solapar dos corridas de la misma rutina, arranca su sesión y actualiza `RoutineRun` + `Routine.lastStatus` al llegar `session.turn_ended`.
  - Si `sessions.start` falla (p. ej. poca RAM), la corrida queda registrada con `status: "error"` y el motivo.
- **Coordinador (`HubToolset`, `roles/coordinador.yaml`)**: herramientas `routines_list`, `routine_save`, `routine_delete`, `routine_run`.
- **Kotlin `shared`**: modelos en `Routine.kt`, `RoutineRepository`, `TaskRepository.stop` y cableado en `PotionGraph` (`graph.routines`). Sin cambios en la UI de Compose (se hará directo en GPUI).

## Verificación
- Esquemas regenerados (`protocol/schema/*.json`) y fixture `protocol/examples/routines.json` validado en hub y Kotlin (`ProtocolFixturesTest`).
- Tests de `task.stop` en `hub/test/terminal.test.ts` y `TerminalTasksRepositoryTest.kt`.
- Tests de `computeNextRun`, SQLite, `tick()`, MCP y eventos en `hub/test/routines.test.ts` y `RoutineRepositoryTest.kt`.
