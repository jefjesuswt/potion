# Feature: Cabecera del chat

## Propósito
Mostrar la persona, la sesión activa y su estado en la cabecera del chat, y permitir detener una sesión viva.

## Archivos
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/ChatHeader.kt` — cabecera del chat en Compose
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/NewChatScreen.kt` — nueva sesión con selector de carpeta en Compose
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/StickToBottom.kt` — auto-scroll y botón «Jump to latest» en Compose
- `app/ui/src/commonMain/kotlin/dev/potion/ui/app/SessionWorkspace.kt` — cableado de acciones de sesión
- `gpui/src/ui/chat/header.rs` — cabecera del chat en GPUI
- `gpui/src/ui/chat/new_chat.rs` — nueva sesión con proyectos recientes y diálogo nativo de carpeta (`prompt_for_paths`) en GPUI
- `gpui/src/ui/chat/stick_to_bottom.rs` — auto-scroll y botón «Jump to latest» en GPUI
- tests: `app/desktopApp/src/test/kotlin/dev/potion/desktop/StopActionsTest.kt`, `gpui/src/ui/chat/new_chat_test.rs`, `gpui/src/ui/chat/stick_to_bottom_test.rs`

## Datos de prueba
- Una sesión en estado vivo (`Running`, `Idle`, etc.) y otra en estado `Stopped`.
- Personas con sesiones anteriores en distintos `projectDir` (más `~/.potion/chats`, que se excluye de recientes).
- Para los enlaces (solo web): tarjeta «Login validates the email» (id corto a la vista), una tarjeta archivada, un `card:deadbeef` que no coincide con ninguna, un SHA suelto `9f3a1c2e` que tampoco coincide, dos tarjetas que comparten los mismos 8 hex iniciales y una sesión «No environment» sin `projectDir`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Detener sesión | Abrir una sesión viva (`isLive`) | Botón `stop_session` (descripción «Stop session») en la cabecera; al pulsarlo envía `session.stop` con el id de la sesión. En sesiones `Stopped` o `Error`, `stop_session` no existe |
| 2 | Home sin sesión | Abrir la app sin sesión ni persona elegida | Sin cabecera de chat (ni persona ni «New session»); el cuerpo muestra «Pick a persona to start a chat or open a debate.» |
| 3 | Auto-scroll y «Jump to latest» | Estar al final de un chat largo y recibir mensajes; después subir con el scroll | Al final, los mensajes nuevos mantienen el scroll abajo y `jump_to_latest` no aparece; al subir, la vista no salta al llegar mensajes y aparece `jump_to_latest`: botón redondo (40 dp, solo la flecha abajo, descripción accesible «Jump to latest») y, mientras el agente trabaja, un anillo animado alrededor del botón (`jump_to_latest_spinner`), nunca un spinner al lado de la flecha, que vuelve al final al pulsarlo |
| 4 | Nueva sesión con carpeta | Elegir una persona sin sesión activa | Bienvenida «What are we working on?», lista de proyectos recientes (`new_chat_folder`), opción `new_chat_no_env` («No environment») y `new_chat_browse_folder` («Browse folders…», abre diálogo nativo de carpetas en GPUI). Al enviar el primer mensaje, `session.start` lleva el `projectDir` elegido (o ninguno si «No environment»). En la web, como `NewChatScreen.kt`: ver 4a–4e |
| 5 | Enlace a tarjeta (solo web) | Mensaje con `card:<id>` (uuid o 8 hex) o un id corto suelto de 8 hex que coincide con una sola tarjeta del proyecto | Chip `card_link_<8>` con el título corto y el color del estado (etiqueta accesible «Open card: <título>»); al tocarlo se abre el tablero con esa tarjeta abierta (ruta `/card/:id`, ya existe en el router web 0.1), también en móvil. Vale dentro de código en línea (una comilla: el caso principal, así lo escribe el agente); en bloque de código cercado sale literal, sin chip |
| 6 | Enlace a archivada (solo web) | `card:<id>` de una tarjeta archivada | Chip `card_link_<8>` con insignia `card_link_archived` («Archived»/«Archivada»); el detalle se abre con la misma marca de archivada |
| 7 | Id inexistente (solo web) | `card:deadbeef` que no coincide con ninguna tarjeta, o un 8 hex suelto que no coincide (p. ej. un SHA de commit como `9f3a1c2e`) | Se queda como texto normal, sin chip |
| 8 | Prefijo ambiguo (solo web) | 8 hex que comparten dos tarjetas del proyecto | Sin chip (texto normal): el enlace corto tiene que ser inequívoco |
| 9 | Sesión sin proyecto (solo web) | Chat «No environment» (sesión sin `projectDir`) con un `card:<id>` | Se resuelve contra el proyecto seleccionado en el filtro (`selector-environment.md`); sin proyecto seleccionado, texto normal |
| 10 | Acciones humanas en el detalle (solo web) | Abrir una tarjeta desde un enlace | El detalle enseña `mark_done_btn` («Mark done» en Verified, ver `pipeline.md` estado 8), `archive_btn` («Archive», con motivo en blocked/backlog) y `steer_field` («Message the worker»); son gestos del humano, el agente nunca los pulsa por su cuenta |

## Pantalla de chat en la web (J3, como Compose)
Web: `web/src/chat/` (`ChatHeader.tsx`, `Feed.tsx`, `ToolCalls.tsx`, `Markdown.tsx`, `Composer.tsx`, `ChatFooter.tsx`; lógica pura en `transcript.ts`, `toolView.ts`, `markdown.ts`; tests `j3.test.ts`, `Feed.test.ts`, e2e `web/e2e/chat.spec.ts` y `web/e2e/visual-j3.spec.ts`). Datos de prueba: `web/e2e/visual/chat-seed.ts` (las conversaciones de `docs/visual/compose/chat-*.png`).

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 11 | Cabecera | Abrir cualquier chat humano | `chat_header`: atrás redondo `screen_back` (solo móvil), mascota `mascot_<persona>`, nombre, «/», la sesión con flecha (`chat_session_menu`: otras sesiones de la persona y `chat_new_session` «New session»), estado `chat_state` en texto apagado («Working», «Ready», «Waiting for permission», «Error»; «Queued» como píldora; en una sesión parada no hay `chat_state` y la mascota sale como lista), `stop_session` en vivas, y `open_agent_btn` («Agent panel», `panel-agente.md`). En tus chats no hay «⋯» |
| 12 | Tu mensaje | Mensaje tuyo | Burbuja `user_message` a la derecha (bubbleMe), sin marcas cuando el agente ya lo recibió |
| 12b | Mensaje en cola | Escribir mientras el agente trabaja (`user_message.duringTurn`) | La burbuja sale normal con la píldora `user_message_queued` «Queued» encima y, debajo, el botón pequeño `user_message_send_now` «Send now» (el contenedor `.msg-me` lleva `data-pending`). Se entrega como hoy: steer tras la siguiente herramienta, «Queue» al acabar el turno. «Send now» llama a `session.interrupt` sin texto: corta el turno y el agente toma el mensaje (sale «Interrupted», estado 17). Al tocarlo, el botón pasa a «Sending…» apagado hasta que el hub responde (un solo interrupt: un doble toque no corta el turno que ya atiende el mensaje). Al entregarse (siguiente `tool_result` para steer en claude; `turn_end` para todo, y siempre en los runtimes de un proceso por turno, que no meten steer a mitad de turno) la píldora y el botón desaparecen. Quién está en cola lo dice el hub: registra el `user_message` con `duringTurn: true` solo si el agente estaba en un turno (igual tras recargar o en otro dispositivo). Un turno que acaba sin `turn_end` (`runtime_error`, o parada) también cierra la cola, y un mensaje sin `duringTurn` (el agente estaba libre, p. ej. el que reanuda una sesión parada) cierra lo anterior: nunca sale en cola. Con el agente libre el mensaje abre turno y nunca sale en cola; los avisos de agentes no llevan marca |
| 13 | Texto del agente | Respuesta con markdown | `agent_text` sin burbuja: negrita, listas, `código en línea` y bloques `code_block` con cabecera (lenguaje o «code») y `code_copy` «Copy»; mientras llega por `text_delta` se pinta en vivo (`data-streaming`) y el `text` final lo sustituye |
| 14 | Herramienta | `tool_use` (+ `tool_result`) | `tool_call`: punto de estado (verde hecho, azul `running`, rojo `error`), icono por tipo (`tool_call_icon` con `data-kind`: terminal, read, edit, search, web, agent, question, potion, other), «Bash · git log --oneline» en mono, y ›; al tocarla, `tool_call_input` y `tool_call_output`. Nunca JSON crudo: si el resumen es JSON sale la pregunta o el primer texto, o solo el nombre; el input desplegado va en líneas «clave: valor», lo anidado (TodoWrite, MultiEdit, AskUserQuestion) con sangría y listas con «- », como YAML |
| 15 | Herramientas agrupadas | 3 o más herramientas seguidas | Un desplegable `tool_group` «Ran N tools · Bash, Read» con el estado del grupo; dentro, cada `tool_call` |
| 16 | Herramientas de Potion y delegación | `mcp__potion__*`, `Task`/`Agent` | Mini card `tool_card`: icono, qué hizo («Moved a card to Review», «Attached evidence», «Delegated to an agent»…) y detalle |
| 17 | Fin de turno | `turn_end` | El fin normal (`outcome: success`) no pinta nada: nada de «Turn finished · $x». Solo al cortar o fallar, `turn_end` centrado: «Interrupted» o «Turn ended with an error»; `runtime_error` como aviso rojo |
| 18 | Pensando | Sesión `running`/`starting` sin texto llegando ni nada pendiente tuyo | `thinking_row`: mascota trabajando + «Kai is thinking…» |
| 19 | Preguntas y permisos | Set de preguntas o permiso de la sesión | Pendientes al final (`questions_card_<id>`, `permission_card_<id>`, con la mascota); respondidas en el sitio de su `tool_use` (clarify.md). El conteo va en singular con una: «1 question» / «{n} questions» |
| 20 | Compositor | Siempre (salvo nodo caído) | `composer`: caja redondeada; texto «Message Kai…» siempre, trabaje o no (también parada: el mensaje la reanuda sin aviso); «+» `composer_attach`, micrófono `composer_mic` si hay `voice`; trabajando, sin pista ni aviso de steer: `composer_queue` «Queue» con texto y `composer_stop` redondo sin texto; si no, `composer_send` (flecha). Al enfocar, solo cambia el borde de la caja: nada de rectángulo de foco nativo dentro |
| 22 | Hilos lanzados desde el chat | El chat tiene tareas de agente hijas (`parentSessionId`) | **Nada** sobre el compositor: `thread_strip` ya no existe. Los hilos están en el panel del agente (`open_agent_btn` en la cabecera, sección «Agent threads», `panel-agente.md` estado W5). La fila «X replied →» del feed se queda |
| 23 | Anotar en una tarea | Pantalla de chat de una tarea de agente (`startedBy` ≠ `you`) | «⋯» (`chat_more`) trae solo «Annotate» (`thread_note_btn`, chats-de-agentes.md estado 8); sin el cambio de hub sale `thread_note_na` «Annotating needs the hub change (see notes)». En tus chats no sale «⋯» |
| 21 | Sesión parada | Sesión `stopped` | Se ve como un chat normal: sin `chat_state` en la cabecera, sin nota sobre el compositor (no hay `session_stopped_note` en el chat), texto «Message Kai…» y sin `stop_session`. Escribir la reanuda. «Stopped» solo se ve en listas (lista de sesiones, menú `chat_session_menu`) y en los hilos de agentes (`chats-de-agentes.md` 5) |
| 24 | Tu mensaje con adjuntos | Enviar una foto y un archivo de texto (pie-del-compositor.md 11) | Encima de tu burbuja, alineados a la derecha, `user_message_attachments`: la foto como miniatura de 120 px (`message_attachment_0`, botón «Open sunset.jpg»; imagen `message_attachment_0_thumb`) y el archivo como chip `message_attachment_1` con icono, nombre y tamaño. Solo adjuntos sin texto: sin burbuja vacía. Sigue tras recargar (historial del hub) |
| 25 | Foto a pantalla completa | Tocar `message_attachment_0` | El visor de la evidencia (`attachment_viewer`, hoja a pantalla completa con el nombre y ✕, imagen `evidence_image` con zoom); ✕ o Escape lo cierran. Si el enlace falla: «Couldn't open this file» con «Try again» |

## Sesión nueva en la web (tarjeta eecd677d, como Compose)
Web: `web/src/chat/NewChat.tsx` (pantalla), `web/src/chat/FolderBrowser.tsx` (explorador en la hoja del kit), `web/src/sessions/NewSession.tsx` (ruta `/session/new?persona=<id>`: recientes, propuesta del selector y `session.start`). Tests: `web/src/chat/new-chat.test.tsx`, e2e `web/e2e/chat.spec.ts` («nueva sesión …») y `web/e2e/visual-new-chat.spec.ts`. Referencia Compose: `NewChatShotsTest` (Compose Desktop) → `docs/visual/compose/new-chat*.png`. Datos: Ada con demo-app, potion y kitto recientes (y un hub sin sesiones para el vacío).

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 4a | Con carpetas | Tocar una persona en la portada | `new_chat_header`: atrás `screen_back` (solo móvil), mascota `mascot_<persona>`, nombre, «/» y «New session». Mascota grande, «What are we working on?» y `new_chat_lead` «Ada · Coordinator. Same memory as always, fresh context.». Tarjeta con una fila `new_chat_folder` por environment reciente (los worktrees cuentan como su repo; máx. 5): icono de carpeta, nombre corto y la ruta en gris (`~` si es del home del hub), la elegida con la marca; `new_chat_no_env` «No environment» / «Just chat; the session is still saved». Otra tarjeta con `new_chat_browse_folder`. Abajo el compositor del chat (`composer_text` «Message Ada…», `composer_send`) y su pie (modelo, modo y uso) sin el entorno. Sin `<select>` ni `<textarea>` sin estilo |
| 4b | Vacío | Ninguna sesión con carpeta | Sin filas `new_chat_folder`; `new_chat_no_env` marcada |
| 4c | Propuesta | Environment elegido en el selector de la portada | La propuesta es ese environment (`selector-environment.md` estado 7); con «No environment», ninguna; con «All», la carpeta más reciente |
| 4d | Explorar | `new_chat_browse_folder` | Hoja `new_chat_browse` «Where do we work?»: migas `crumb:<ruta>` (la actual a la vista), «..» `new_chat_browse_up` «Up one level», subcarpetas `new_chat_browse_entry` (píldora «git» en repos), «No folders here.» si no hay; `new_chat_browse_cancel` «Cancel» y `new_chat_browse_use` «Use this folder» (primario del kit). Si la carpeta propuesta no existe en la máquina del hub, abre en su home. La elegida entra la primera en la lista, marcada, y se queda aunque se cambie a otra |
| 4e | Arrancando y error | Enviar el primer mensaje | Mientras `session.start` está en vuelo: `new_chat_starting` «Starting Ada's session…», mascota «starting», filas y compositor deshabilitados. Al crearse, abre `/session/<id>`. Si falla: `new_chat_error` «Couldn't start the session» con el mensaje del hub y `new_chat_retry` «Retry» (reenvía lo mismo); el compositor vuelve a estar activo. El modelo, esfuerzo y modo elegidos en el pie viajan en `session.start` |

## Textos (sesión nueva, solo web)
| en | Dónde |
|---|---|
| New session | `new_chat_header` |
| What are we working on? · {name} · {role}. Same memory as always, fresh context. | bienvenida |
| No environment · Just chat; the session is still saved · Browse folders… | picker |
| Where do we work? · Up one level · No folders here. · Cancel · Use this folder | `new_chat_browse` |
| Starting {name}'s session… · Couldn't start the session · Retry | 4e |

## Textos (pantalla de chat, solo web)
| en | Dónde |
|---|---|
| Working · Ready · Waiting for permission · Error · Queued | `chat_state` |
| New session · Fresh context | `chat_session_menu` |
| Show agent messages in chat | `show_agent_messages` en Settings → Chat (`ajustes.md` estado 6) |
| Interrupted · Turn ended with an error | `turn_end` |
| Queued · Send now · Sending… | `user_message_queued` · `user_message_send_now` (estado 12b) |
| {name} is thinking… | `thinking_row` |
| Ran {n} tools · {names} | `tool_group` |
| Message {name}… | `composer_text` |
| Queue | `composer_queue` (trabajando, con texto) |
| Agent panel | `open_agent_btn` |
| Annotate · Leave a note without interrupting | `chat_more` en tareas |
| code · Copy · Copied | `code_block` |

## Textos (enlaces, solo web)
| en | es | Dónde |
|---|---|---|
| Open card: {title} | Abrir tarjeta: {título} | Etiqueta accesible del chip `card_link_<8>` (estado 5) |
| Archived | Archivada | Insignia `card_link_archived` del chip y marca del detalle (estado 6) |

## Fuera de alcance
El panel del agente (`panel-agente.md`). Los avisos de agentes, el pie y las tarjetas de petición tienen sus propios mapas.
