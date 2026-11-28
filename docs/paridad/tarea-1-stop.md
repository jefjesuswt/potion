# Tarea 1: botones «Stop session» y «Stop task» en Compose

Repo Potion (Kotlin Compose Multiplatform en `app/`). Lee primero `CLAUDE.md` y `docs/features/componentes.md`.

## Objetivo
GPUI ya tiene dos botones que Compose no tiene. Añádelos en Compose con el mismo comportamiento:
1. **Detener la sesión** desde la cabecera del chat.
   - Referencia GPUI: `gpui/src/ui/chat/header.rs`, botón `stop_session`, visible solo si `session.state.is_live()`.
2. **Detener una tarea en segundo plano** desde su diálogo de salida.
   - Referencia GPUI: `gpui/src/ui/panel/terminal.rs`, botón `stop_task_btn` «Stop», visible solo si la tarea está `Running`.

## Dónde
- **Cabecera:** `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/ChatHeader.kt`, que recibe un slot `trailing`. Se usa en `app/ui/.../app/SessionWorkspace.kt`.
  - Añade el botón con el componente `IconAction` (`components/IconAction.kt`). Usa el icono de stop de `PotionIcons`; si no existe, añádelo siguiendo el patrón de `components/Icons.kt`.
  - Al pulsarlo se llama a `SessionRepository.stop(sessionId)` (`app/shared/.../data/SessionRepository.kt:71`). Hazlo desde una coroutine, como ya se hace con otras acciones del repositorio en `SessionWorkspace.kt` / `ChatScreen.kt`. Si falla, el error se muestra igual que en esas acciones.
  - Test tag `stop_session`, descripción de accesibilidad «Stop session».
  - Visible solo cuando `session.state.isLive` (`Models.kt:24`).
- **Tareas:** `app/ui/.../terminal/BackgroundTasks.kt`, función `TaskOutputDialog`.
  - Añade un botón «Stop» en las acciones del `PotionDialog` (junto a «Close»), solo si `task.status == TaskStatus.Running`. Usa los botones de `components/Buttons.kt`.
  - Llama a `TaskRepository.stop(task)` (`app/shared/.../data/TaskRepository.kt:29`). `TaskOutputDialog` hoy no recibe el repositorio: añádele un parámetro `onStop: (suspend () -> Unit)?` y pásalo desde `BackgroundTasksSection`, que ya tiene `tasks: TaskRepository`.
  - Test tag `stop_task_btn`.

## Reglas
- No toques `gpui/`, `hub/` ni el protocolo.
- No hagas commits ni cambies de rama.
- No dibujes componentes a mano: usa los de `components/`. El test `ComponentRuleTest` falla si usas `IconButton(`, `DropdownMenu(` y similares.
- Cambio mínimo: nada de refactors fuera de esto.

## Hecho cuando
1. Hay dos tests nuevos en `app/desktopApp/src/test/kotlin/dev/potion/desktop/`, en el estilo de `TerminalViewTest.kt`, que usa `runComposeUiTest` y un hub falso que responde a `call`:
   - con una sesión `running`, `stop_session` existe y al pulsarlo se envía `session.stop` con su id; con una sesión `stopped` no existe;
   - en el diálogo de una tarea `Running`, `stop_task_btn` existe y al pulsarlo se envía `task.stop`; con una tarea `Completed` no existe.
2. Pasa `cd app && ./gradlew -q :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin`, y después corres `./gradlew --stop`.
3. Actualiza `docs/features/terminal-y-tareas.md` con el estado «Detener tarea», y el mapa que cubra la cabecera del chat (si no hay ninguno, créalo en `docs/features/chat.md` con solo este estado).
4. Al terminar, escribe un resumen corto: archivos tocados, tests añadidos y su resultado real (copia la última línea de Gradle).
