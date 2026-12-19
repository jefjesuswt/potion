# Feature: Terminal real y tareas en segundo plano

> docs/decisions/0032. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Una shell de verdad del equipo del hub dentro de la app (también desde el móvil: `sudo pacman -Syu`, `htop`, `vim`), y la lista de comandos que los agentes dejaron corriendo en segundo plano con su salida.

## Archivos
- `hub/src/terminal/terminal-service.ts`, `hub/src/terminal/pty.ts` — shells (PTY de Bun)
- `hub/src/commands/background-commands.ts`, `hub/src/runtime/claude/command-event-mapper.ts` — comandos en segundo plano
- `app/ui/src/commonMain/kotlin/dev/potion/ui/terminal/ShellTerminal.kt` — emulador + barra de teclas
- `app/ui/src/commonMain/kotlin/dev/potion/ui/terminal/ShellSession.kt` — emulador ↔ hub
- Clientes congelados (0054): Android y GPUI conservan su sección y visor con los nombres anteriores.
- `app/ui/src/commonMain/kotlin/dev/potion/ui/panel/TerminalView.kt` — panel "Terminal"
- `gpui/src/ui/panel/terminal.rs`, `gpui/src/ui/panel/ansi.rs`, `gpui/src/ui/sidebar.rs` — emulador `vt100` en GPUI (congelado)
- web: `web/src/terminal/` (`ShellTerminal.tsx`, `ShellSession.ts`, `keys.ts`, `touchScroll.ts`, `commands.ts`, `BackgroundCommands.tsx`, `CommandOutput.tsx`; `xterm.ts` se carga aparte) y `web/src/panel/TerminalTab.tsx`; tests `web/src/terminal/terminal.test.tsx`, e2e `web/e2e/terminal.spec.ts` y `web/e2e/visual-terminal.spec.ts`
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
| 8 | Comandos en el sidebar | Un agente lanza un Bash en segundo plano | `background_commands`: "Background commands · N running", una fila `command:<id>` por comando con su estado |
| 9 | Salida de un comando | Tocar una fila | Diálogo `command_output` con la salida en vivo (cada segundo mientras corre) y la píldora de estado |
| 10 | Sesión muerta | La sesión del comando se detuvo | El comando pasa a "stopped"; el diálogo dice que ya no se puede leer |
| 11 | Detener comando | Abrir la salida de un comando `Running` y pulsar `stop_command_btn` | En `command_output`, botón `stop_command_btn` "Stop" visible solo si está `Running`; al pulsarlo envía `command.stop` y el comando pasa a "stopped" (el botón desaparece) |

## Estados en la web (tarjeta b01d4c61)
Los estados 1–6 y 8–11 valen también en la web con los test tags `command_*` de la tabla siguiente (los clientes congelados 0054 conservan los suyos anteriores). El 7 (`gate_log`) no está: el chat web no abre la salida de un gate en el panel.

Datos: `web/e2e/visual/terminal-seed.ts`. La shell es una bash real del hub de prueba; las tareas solo nacen de un Claude vivo, así que se contestan en el WebSocket.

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
- Tareas de opencode/agy (solo Claude informa de tareas en segundo plano).
