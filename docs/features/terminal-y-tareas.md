# Feature: Terminal real y comandos en segundo plano

> docs/decisions/0032. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Una shell de verdad del equipo del hub dentro de la app (también desde el móvil: `sudo pacman -Syu`, `htop`, `vim`), y la lista de comandos que los agentes dejaron corriendo en segundo plano con su salida.

## Archivos
- `hub/src/terminal/terminal-service.ts`, `hub/src/terminal/pty.ts` — shells (PTY de Bun)
- `hub/src/commands/background-commands.ts`, `hub/src/runtime/claude/command-event-mapper.ts` — comandos en segundo plano
- `app/ui/src/commonMain/kotlin/dev/potion/ui/terminal/ShellTerminal.kt` — emulador + barra de teclas
- `app/ui/src/commonMain/kotlin/dev/potion/ui/terminal/ShellSession.kt` — emulador ↔ hub
- Clientes congelados (0054): Android y GPUI conservan sus archivos, textos y test tags anteriores (`background_tasks`, `task:<id>`, `task_output`, `stop_task_btn`). El protocolo 0.46 renombró `tasks.list`/`task.output`/`task.stop`/`task.changed` a `commands.*`/`command.*` sin alias: esos clientes ya no reciben la lista, ni la salida, ni pueden parar comandos en segundo plano.
- `app/ui/src/commonMain/kotlin/dev/potion/ui/panel/TerminalView.kt` — panel "Terminal"
- `gpui/src/ui/panel/terminal.rs`, `gpui/src/ui/panel/ansi.rs`, `gpui/src/ui/sidebar.rs` — emulador `vt100` en GPUI (congelado)
- web: `web/src/terminal/` (`ShellTerminal.tsx`, `ShellSession.ts`, `keys.ts`, `touchScroll.ts`, `commands.ts`, `BackgroundCommands.tsx`, `CommandOutput.tsx`; `xterm.ts` se carga aparte) y `web/src/panel/TerminalTab.tsx`; tests `web/src/terminal/terminal.test.tsx`, e2e `web/e2e/terminal.spec.ts` y `web/e2e/visual-terminal.spec.ts`
- tests: `hub/test/terminal.test.ts`, `gpui/src/ui/panel/panel_test.rs`, `app/desktopApp/src/test/kotlin/dev/potion/desktop/TerminalViewTest.kt`, `StopActionsTest.kt`, `TerminalLiveTest.kt` (hub y shell reales, con `POTION_TERMINAL_HOME`), `app/ui/src/commonTest/kotlin/dev/potion/ui/TerminalKeysTest.kt`, `app/shared/src/commonTest/kotlin/dev/potion/shared/TerminalTasksRepositoryTest.kt`

## Datos de prueba
- Hub corriendo y app emparejada. Una sesión abierta (el panel Terminal vive en la vista de sesión).
- Comandos: pedir a una sesión de Claude "ejecuta `sleep 120 && echo fin` con Bash en segundo plano".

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
| 8 | Comandos en el sidebar (clientes congelados 0054) | Un agente lanza un Bash en segundo plano | En Android/GPUI: `background_tasks` con "Background tasks · N running" y fila `task:<id>`; con protocolo 0.46 ya no llegan datos (ver Web W7 para los tags nuevos) |
| 9 | Salida de un comando (clientes congelados 0054) | Tocar una fila | En Android/GPUI: diálogo `task_output` con la salida en vivo; con protocolo 0.46 no se puede abrir (ver Web W8) |
| 10 | Sesión muerta (clientes congelados 0054) | La sesión del comando se detuvo | En Android/GPUI: el comando pasa a "stopped" y el diálogo dice que ya no se puede leer; sin `task.output` en 0.46 no aplica (ver Web W8) |
| 11 | Detener comando (clientes congelados 0054) | Abrir la salida de un comando `Running` y pulsar `stop_task_btn` | En Android/GPUI: `task_output` con `stop_task_btn` "Stop" visible solo si está `Running`; envía `task.stop`; con protocolo 0.46 el hub ya no lo acepta (ver Web W8) |

## Estados en la web (tarjeta b01d4c61)
En la web única (0054), los estados 1–6 y 8–11 se cumplen con los test tags `command_*` de la tabla siguiente; los estados 8–11 de los clientes congelados no tienen esos tags ni reciben comandos con protocolo 0.46. El 7 (`gate_log`) no está: el chat web no abre la salida de un gate en el panel.

Datos: `web/e2e/visual/terminal-seed.ts`. La shell es una bash real del hub de prueba; los comandos solo nacen de un Claude vivo, así que se contestan en el WebSocket.

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| W1 | Pestaña | `panel_tab_terminal` en el panel del agente, o `agent_commands_row` en la pestaña Agent | Arriba los comandos de **esa sesión** y debajo `shell_terminal`, oscura también con el tema claro. Es una sola shell por navegador, compartida entre sesiones, y empieza en la carpeta personal del equipo del hub |
| W2 | Teclas | Hoja, o columna en una pantalla táctil | `terminal_keys`: `key_Esc`, `key_Tab`, `key_Ctrl`, flechas, `key_Pipe`, `key_Tilde` y `key_Keyboard`, de 44 px de alto. Tocarlas no cierra el teclado del sistema, y la hoja o la columna quedan encima de él. En la columna con ratón no salen y la terminal coge el foco sola |
| W3 | Escape | Escape con el foco en la shell | Va a la shell (vim, less); la hoja se cierra con ✕ o tocando fuera |
| W4 | Dedo | Arrastrar sobre la terminal | Mueve el historial línea a línea; en pantalla alternativa, el programa |
| W5 | Retomar | Cerrar el panel, cambiar de pestaña, recargar la página o perder la conexión | La misma shell con lo último que mostró (su id queda en el navegador). Si el hub se reinició, una nueva |
| W6 | Shell terminada o sin hub | `exit`; hub caído, también a mitad | `terminal_notice`: «Shell exited.» con `terminal_restart` «New shell», o «Can't reach the hub: …» con «Retry». Sin conexión lo tecleado se descarta; al volver se retoma sola |
| W7 | Comandos | La sesión dejó comandos en segundo plano | `background_commands`: «Background commands», «1 running» y una fila `command:<id>` por comando, «Failed · 12 min ago»: todos los que corren y los 3 últimos terminados. Sin comandos, la sección no sale. Al reconectar se vuelve a pedir la lista: lo que acabó mientras tanto deja de salir como «Running» |
| W8 | Salida | Tocar una fila | `command_output` en la misma pestaña, con `command_back`, `command_status` (Running, Done, Failed, Stopped) y la salida en vivo. «Showing the last 8 KB.» si está recortada; «No output yet.»; «Couldn't load the output.» con `command_retry`; con la sesión terminada, «The session that ran it has ended, so its output can't be read anymore.». Si ya se había leído algo, se queda en pantalla con `command_notice`: «The session that ran it has ended. This is the last output read.» «Couldn't refresh the output.» si falla la lectura, o «Can't reach the hub. The output will update when it's back.» sin conexión, con `stop_command_btn` «Stop» desactivado |

## Evidencia
`docs/evidence/terminal/`: `terminal-escritorio-real.png` (pwsh real por ConPTY: 16/256/truecolor y glifos), `terminal-pixel9.png` (la misma shell en el Pixel 9, build release, con la barra de teclas), `terminal-movil.png`, `tareas-sidebar.png`, `tarea-salida.png`.

Nota: si el hub hereda `NO_COLOR=1`, la shell también lo hereda y pwsh deja de colorear su salida.

## Fuera de alcance
- Varias pestañas de terminal (el hub las soporta; la app usa una).
- Comandos en segundo plano de opencode/agy (solo Claude informa de comandos en segundo plano).
