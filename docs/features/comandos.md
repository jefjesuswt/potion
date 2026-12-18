# Feature: Comandos de barra desde la app

> Tarjeta 1fd7e033. Lo usan los verificadores (skill `verify-feature`). La UI web va en la tarjeta de la web; esta entrega deja el contrato y el hub.

## Propósito
Que escribir `/compact`, `/review`, una skill o un comando de plugin o del proyecto desde Potion ejecute el comando en el runtime, igual que en su terminal, en vez de mandarlo como texto normal. El compositor muestra la lista de comandos que esa sesión tiene, con su descripción y su origen. Como en Claude Code, un comando de prompt (skill, plugin, comando del proyecto o del usuario) también se puede invocar en medio o al final de un mensaje.

## Archivos
- Hub: `hub/src/runtime/slash-commands.ts` (escaneo por runtime: comandos propios, skills y plugins; `parseSlash`), `hub/src/sessions/session-commands.ts` (el hub detecta el comando antes de mandarlo y lo valida), `hub/src/sessions/session-service.ts` (`session.commands`), `hub/src/runtime/claude/claude-runtime.ts` (lista viva del SDK y `commands_changed`), `hub/src/protocol/` (`session.commands`, `source` con `builtin|command|skill|plugin|project`).
- Web: `web/src/chat/slash.ts` (detección del `/`, filtro y inserción en cualquier posición; no abre en URLs ni rutas), `web/src/chat/Composer.tsx` (menú `command_suggestions`, teclado y `loadCommands`), `web/src/chat/ChatView.tsx` y `web/src/chat/NewChat.tsx` (`session.commands` / `runtime.commands`), `web/src/chat/transcript.ts` + `Feed.tsx` (`command_line`), `web/src/chat/send-error.ts` (`command_error`).
- Tests: `hub/test/slash-commands.test.ts` (escaneo y parseo), `hub/test/session-commands.test.ts` (integrado, skill, proyecto y plugin llegan como comando; desconocido da error; comando en medio va como prosa), `web/src/chat/slash.test.ts` (disparo, filtro, inserción, línea y error) y `web/e2e/chat.spec.ts` (menú a mitad de mensaje).
- Mapa relacionado: `paneles-y-comentarios.md` (estado 3b, sugerencias al escribir `/`).

## Datos de prueba
- Sesión de Claude en un proyecto con `.claude/commands/deploy.md`, una skill en `.claude/skills/<nombre>/SKILL.md` y un plugin instalado con `commands/*.toml` y `skills/*/SKILL.md`.
- Sesión de opencode en un proyecto con `.opencode/command/propio.md` y una skill en `.opencode/skills/`.
- Sesión de agy con un workflow en `.agent/workflows/`.
- Un comando que no existe (`/nope`) y texto normal que no empieza por `/`.

## Comandos por runtime
| Runtime | Integrados de reserva (sin sesión viva) | Cómo ejecuta |
|---|---|---|
| Claude | `/compact`, `/clear`, `/model`, `/cost`, `/context`, `/memory`, `/usage`, `/help`, `/status`, `/init`, `/review`, `/code-review` | El SDK los despacha desde el prompt. La lista viva (`supportedCommands`/`commands_changed`) manda e incluye skills y plugins; los de `terminal_slash_commands` se ocultan |
| opencode | `/compact` (headless). Los de la TUI (`/new`, `/sessions`, `/models`, `/undo`, `/redo`, `/clear`, `/export`, `/status`, `/usage`…) no existen en `run` y no se ofrecen | 1.x: `--command`; 2.x: el texto tal cual. Los suyos viven en `.opencode/command(s)` y `.opencode/skills` |
| agy | los workflows de `.agent/workflows` | como texto, que es como los entiende |

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Lista al escribir `/` | Escribir `/` al principio o tras un espacio, también en medio de un mensaje | `command_suggestions` con una fila por comando (`command_suggestion_<name>`): nombre, descripción y origen (`Integrated`/`Command`/`Skill`/`Plugin`/`Project`). Se filtra al seguir escribiendo; ↑/↓ e Intro o Tab eligen; Esc cierra |
| 2 | Integrado | Enviar `/compact` en una sesión de Claude con historial | El runtime recibe el comando (no el texto con la línea `[desde: …]`). En el chat sale una línea de sistema `command_line` («Ran /compact»), no una burbuja tuya. Después llega el resumen de compactación |
| 3 | Comando del proyecto | Enviar `/deploy staging` | Se ejecuta `deploy` con `staging` como argumentos; `command_line` muestra «Ran /deploy staging» |
| 4 | Skill | Enviar `/caveman` | Se ejecuta la skill; `command_line` con su nombre |
| 5 | Plugin | Enviar `/ponytail:review el diff` | Se ejecuta el comando del plugin; `command_line` con su nombre |
| 6 | opencode u otro runtime | Enviar `/compact` en una sesión de opencode (o un workflow en agy) | Se ejecuta con la vía de ese runtime (opencode 1.x: `--command`; 2.x: el texto tal cual; agy: su workflow). `/compact` es el equivalente de `/compact` de Claude |
| 7 | Texto normal | Enviar «hola» o «/tmp es una carpeta» (también con la sesión de Claude parada) | Burbuja normal, con la línea de origen de la app como siempre y sin `command` en el `user_message`. Un `/palabra` con argumentos que no es un comando conocido es prosa, no error |
| 8 | Comando desconocido | Enviar `/nope` (sin argumentos) en una sesión viva o en opencode/agy | `command_error` en el compositor: «The claude runtime doesn't support /nope here. Type / to see the commands it has.» El mensaje no se guarda ni sale burbuja. En una sesión de Claude parada el hub deja que decida el SDK, porque su lista cambia con la versión |
| 9 | Sesión parada | Abrir una sesión parada y escribir `/` | La lista sale del disco de su runtime (comandos, skills y plugins del proyecto y del usuario); al enviar, la sesión se reanuda y el comando corre. El error de un comando desconocido se decide antes de reanudar cuando la lista es conocida (opencode/agy) |
| 10 | Sesión sin proyecto | Chat sin environment | Solo los comandos globales, las skills y los integrados: no hay comandos del proyecto |
| 11 | Lista que cambia en vivo | Claude descubre una skill al trabajar en una subcarpeta (mensaje `commands_changed` del SDK) | La siguiente vez que se abre `/` aparece la lista nueva, sin reiniciar la sesión |
| 12 | Comando en medio de un mensaje | Escribir «Revisa esto /des con calma» y elegir `/design` en el menú | El menú sale tras el espacio y se filtra por `des`; `command_suggestion_design` aparece y los integrados (`/compact`, `/clear`, `/model`…) no. Al elegir queda «Revisa esto /design con calma» con el cursor tras el comando. Al enviar, la burbuja es normal, con la línea `[desde: …]` y sin `command` en el `user_message`; Claude expande la skill o prompt en esa posición. En opencode 1.x no se expande en medio: va como texto (solo el mensaje entero usa `--command`); opencode 2.x y agy lo reciben como texto |
| 13 | Integrados solo solos | Escribir «texto /compact» (o enviar `/compact` con texto alrededor) | El menú no ofrece integrados cuando hay texto antes o después; si se escribe a mano va como prosa, no se valida ni se ejecuta. Solo `/compact` como mensaje entero se marca como `command` y sale `command_line` |
| 14 | Sin menú en URLs ni rutas | Escribir `http://example.com/x`, `a/b` o `/ruta/archivo` | `command_suggestions` no aparece: el `/` solo abre al inicio o tras un espacio y la barra dentro de una ruta o URL no cuenta |

## Cómo lo resuelve el hub
- `parseSlash` solo acepta `/nombre` o `/nombre argumentos` al principio del mensaje. El hub lo detecta **antes** de anteponer la línea `[desde: …]`; si no, Claude y opencode lo leerían como texto.
- La validación ocurre **antes** de reanudar una sesión parada: un comando desconocido con una lista conocida (opencode, agy o un Claude vivo) se rechaza sin lanzar el proceso. En un Claude parado no hay lista viva fiable (cambia con la versión y los plugins), así que el hub manda el comando y decide el SDK, salvo los de terminal (`doctor`, `color`, `focus`, `reload-plugins`), que se rechazan siempre. Un `/palabra` con argumentos que no está en la lista es prosa («/tmp es una carpeta») y va como mensaje normal.
- La lista de `session.commands` sale de `supportedCommands()` del Agent SDK si la sesión está viva (incluye skills y plugins cargados, y `commands_changed` la refresca); si no, del escaneo del disco. Los comandos de `terminal_slash_commands` se ocultan y la lista viva se cruza con el disco para saber si cada uno es `builtin`, `skill`, `plugin`, `project` o `command`.
- El comando se guarda como `user_message` con el texto original y `command: <nombre>` (sin `command`, fue texto normal: la web dibuja la línea de sistema al replay) y se manda al adaptador sin la línea de contexto. Claude lo ejecuta desde el prompt, igual que la terminal; no hay que reimplementarlo. opencode 1.x lo traduce a `--command`; opencode 2.x y agy lo reciben como texto, que es como lo entienden.
- **En medio de un mensaje**: solo los comandos que expanden un prompt (`command`, `skill`, `plugin`, `project`) tienen sentido ahí; los integrados que controlan la sesión (`/clear`, `/compact`, `/model`, `/cost`…) solo van solos. El hub deja el mensaje como prosa normal (`parseSlash` solo mira el inicio): lo guarda sin `command` y lo manda con la línea `[desde: …]`, que no impide que el SDK de Claude expanda `/name` en cualquier posición (comprobado con `claude -p` en medio del texto y con la línea delante). En opencode 1.x un comando en medio no tiene `--command` posible y va como texto; opencode 2.x y agy también lo reciben tal cual. La lista viva en medio se pide a `session.commands` cada vez que se abre el menú, filtrada y sin integrados.
- `session.commands` responde `SlashCommand[]` (`name`, `description`, `source`). `runtime.commands` se queda para cuando la UI solo conoce el runtime y la carpeta (por ejemplo, antes de crear la sesión).

## Textos (inglés en la app)
| en | Dónde |
|---|---|
| Ran /{command} | Línea de sistema `command_line` del comando |
| The {runtime} runtime doesn't support /{command} here. Type / to see the commands it has. | `command_error` |
| Integrated / Command / Skill / Plugin / Project | Origen en la fila de sugerencia |

## Fuera de alcance
- Reimplementar los comandos en el hub: los ejecuta el runtime. El hub solo los detecta, valida y traduce la vía que haga falta.
- Comandos que solo existen en una terminal interactiva (`terminal_slash_commands` del SDK: `doctor`, `color`, `focus`, `reload-plugins`) y los de la TUI de opencode (`/new`, `/models`, `/undo`…): se ocultan de la lista y no se ejecutan.
- Editar el comando ya insertado en el mensaje: el menú solo inserta el texto; si se escribe a mano, va tal cual.
- Subir archivos o dictado junto a un comando: el comando no lleva adjuntos.
