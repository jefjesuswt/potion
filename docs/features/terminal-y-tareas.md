# Feature: Terminal real y tareas en segundo plano

> docs/decisions/0032. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Una shell de verdad del equipo del hub dentro de la app (también desde el móvil: `sudo pacman -Syu`, `htop`, `vim`), y la lista de comandos que los agentes dejaron corriendo en segundo plano con su salida.

## Archivos
- `hub/src/terminal/terminal-service.ts`, `hub/src/terminal/pty.ts` — shells (PTY de Bun)
- `hub/src/tasks/background-tasks.ts`, `hub/src/runtime/claude/task-event-mapper.ts` — tareas
- `app/ui/src/commonMain/kotlin/dev/potion/ui/terminal/ShellTerminal.kt` — emulador + barra de teclas
- `app/ui/src/commonMain/kotlin/dev/potion/ui/terminal/ShellSession.kt` — emulador ↔ hub
- `app/ui/src/commonMain/kotlin/dev/potion/ui/terminal/BackgroundTasks.kt` — sección del sidebar y visor de salida
- `app/ui/src/commonMain/kotlin/dev/potion/ui/panel/TerminalView.kt` — panel "Terminal"
- `gpui/src/ui/panel/terminal.rs`, `gpui/src/ui/panel/ansi.rs`, `gpui/src/ui/sidebar.rs` — emulador `vt100` en GPUI y sección `background_tasks`
- tests: `hub/test/terminal.test.ts`, `gpui/src/ui/panel/panel_test.rs`, `app/desktopApp/src/test/kotlin/dev/potion/desktop/TerminalViewTest.kt`, `StopActionsTest.kt`, `TerminalLiveTest.kt` (hub y shell reales, con `POTION_TERMINAL_HOME`), `app/ui/src/commonTest/kotlin/dev/potion/ui/TerminalKeysTest.kt`, `app/shared/src/commonTest/kotlin/dev/potion/shared/TerminalTasksRepositoryTest.kt`

## Datos de prueba
- Hub corriendo y app emparejada. Una sesión abierta (el panel Terminal vive en la vista de sesión).
- Tareas: pedir a una sesión de Claude "ejecuta `sleep 120 && echo fin` con Bash en segundo plano".

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Shell abierta | Sesión → icono Terminal (escritorio) o pestaña Terminal de la hoja (móvil) | `shell_terminal` con el prompt de la shell, en color y con glifos Nerd Font |
| 2 | Teclas del móvil | Hoja del panel en el móvil | `terminal_keys` con `key_Esc`, `key_Tab`, `key_Ctrl`, `key_Up`…; Ctrl queda marcado hasta la siguiente tecla |
| 3 | Pantalla alternativa | Escribir `htop` o `vim` | Ocupa toda la terminal; al salir vuelve el prompt de antes |
| 4 | Retomar | Cerrar el panel y volver a abrirlo | La misma shell, con lo último que mostró |
| 5 | Shell terminada | Escribir `exit` | Aviso "Shell exited." y botón `terminal_restart` "New shell" |
| 6 | Sin hub | Hub caído al abrir | Aviso con el error y botón "Retry" |
| 7 | Gate abierto | Abrir la salida de un gate desde el chat | `gate_log` encima de la shell |
| 8 | Tareas en el sidebar | Un agente lanza un Bash en segundo plano | `background_tasks`: "Background tasks · N running", una fila `task:<id>` por tarea con su estado |
| 9 | Salida de una tarea | Tocar una fila | Diálogo `task_output` con la salida en vivo (cada segundo mientras corre) y la píldora de estado |
| 10 | Sesión muerta | La sesión de la tarea se detuvo | La tarea pasa a "stopped"; el diálogo dice que ya no se puede leer |
| 11 | Detener tarea | Abrir la salida de una tarea `Running` y pulsar `stop_task_btn` | En `task_output`, botón `stop_task_btn` "Stop" visible solo si está `Running`; al pulsarlo envía `task.stop` y la tarea pasa a "stopped" (el botón desaparece) |

## Evidencia
`docs/evidence/terminal/`: `terminal-escritorio-real.png` (pwsh real por ConPTY: 16/256/truecolor y glifos), `terminal-pixel9.png` (la misma shell en el Pixel 9, build release, con la barra de teclas), `terminal-movil.png`, `tareas-sidebar.png`, `tarea-salida.png`.

Nota: si el hub hereda `NO_COLOR=1`, la shell también lo hereda y pwsh deja de colorear su salida.

## Fuera de alcance
- Varias pestañas de terminal (el hub las soporta; la app usa una).
- Tareas de opencode/agy (solo Claude informa de tareas en segundo plano).
