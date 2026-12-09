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
| 3 | Auto-scroll y «Jump to latest» | Estar al final de un chat largo y recibir mensajes; después subir con el scroll | Al final, los mensajes nuevos mantienen el scroll abajo y `jump_to_latest` no aparece; al subir, la vista no salta al llegar mensajes y aparece `jump_to_latest`: botón redondo (40 dp, flecha abajo, descripción accesible «Jump to latest») con spinner mientras el agente trabaja, que vuelve al final al pulsarlo |
| 4 | Nueva sesión con carpeta | Elegir una persona sin sesión activa | Bienvenida «What are we working on?», lista de proyectos recientes (`new_chat_folder`), opción `new_chat_no_env` («No environment») y `new_chat_browse_folder` («Browse folders…», abre diálogo nativo de carpetas en GPUI). Al enviar el primer mensaje, `session.start` lleva el `projectDir` elegido (o ninguno si «No environment») |
| 5 | Enlace a tarjeta (solo web) | Mensaje con `card:<id>` (uuid o 8 hex) o un id corto suelto de 8 hex que coincide con una sola tarjeta del proyecto | Chip `card_link_<8>` con el título corto y el color del estado (etiqueta accesible «Open card: <título>»); al tocarlo se abre el tablero con esa tarjeta abierta (ruta `/card/:id`, ya existe en el router web 0.1), también en móvil. Vale dentro de código en línea (una comilla: el caso principal, así lo escribe el agente); en bloque de código cercado sale literal, sin chip |
| 6 | Enlace a archivada (solo web) | `card:<id>` de una tarjeta archivada | Chip `card_link_<8>` con insignia `card_link_archived` («Archived»/«Archivada»); el detalle se abre con la misma marca de archivada |
| 7 | Id inexistente (solo web) | `card:deadbeef` que no coincide con ninguna tarjeta, o un 8 hex suelto que no coincide (p. ej. un SHA de commit como `9f3a1c2e`) | Se queda como texto normal, sin chip |
| 8 | Prefijo ambiguo (solo web) | 8 hex que comparten dos tarjetas del proyecto | Sin chip (texto normal): el enlace corto tiene que ser inequívoco |
| 9 | Sesión sin proyecto (solo web) | Chat «No environment» (sesión sin `projectDir`) con un `card:<id>` | Se resuelve contra el proyecto seleccionado en el filtro (`selector-environment.md`); sin proyecto seleccionado, texto normal |
| 10 | Acciones humanas en el detalle (solo web) | Abrir una tarjeta desde un enlace | El detalle enseña `mark_done_btn` («Mark done» en Verified, ver `pipeline.md` estado 8), `archive_btn` («Archive», con motivo en blocked/backlog) y `steer_field` («Message the worker»); son gestos del humano, el agente nunca los pulsa por su cuenta |

## Textos (enlaces, solo web)
| en | es | Dónde |
|---|---|---|
| Open card: {title} | Abrir tarjeta: {título} | Etiqueta accesible del chip `card_link_<8>` (estado 5) |
| Archived | Archivada | Insignia `card_link_archived` del chip y marca del detalle (estado 6) |

## Fuera de alcance
El resto de elementos del chat (compositor, transcripción y paneles laterales), cubiertos por sus propios mapas.
