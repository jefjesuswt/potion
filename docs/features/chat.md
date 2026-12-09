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
- Para los enlaces (solo web): tarjeta «Login validates the email» (id corto a la vista), una tarjeta archivada y un `card:deadbeef` que no coincide con ninguna.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Detener sesión | Abrir una sesión viva (`isLive`) | Botón `stop_session` (descripción «Stop session») en la cabecera; al pulsarlo envía `session.stop` con el id de la sesión. En sesiones `Stopped` o `Error`, `stop_session` no existe |
| 2 | Home sin sesión | Abrir la app sin sesión ni persona elegida | Sin cabecera de chat (ni persona ni «New session»); el cuerpo muestra «Pick a persona to start a chat or open a debate.» |
| 3 | Auto-scroll y «Jump to latest» | Estar al final de un chat largo y recibir mensajes; después subir con el scroll | Al final, los mensajes nuevos mantienen el scroll abajo y `jump_to_latest` no aparece; al subir, la vista no salta al llegar mensajes y aparece `jump_to_latest`: botón redondo (40 dp, flecha abajo, descripción accesible «Jump to latest») con spinner mientras el agente trabaja, que vuelve al final al pulsarlo |
| 4 | Nueva sesión con carpeta | Elegir una persona sin sesión activa | Bienvenida «What are we working on?», lista de proyectos recientes (`new_chat_folder`), opción `new_chat_no_env` («No environment») y `new_chat_browse_folder` («Browse folders…», abre diálogo nativo de carpetas en GPUI). Al enviar el primer mensaje, `session.start` lleva el `projectDir` elegido (o ninguno si «No environment») |
| 5 | Enlace a tarjeta (solo web) | Mensaje con `card:<id>` (uuid o 8 hex) o un id corto suelto de 8 hex que coincide con una tarjeta del proyecto | Chip `card_link_<8>` con el título corto y el color del estado; al tocarlo se abre el tablero con esa tarjeta abierta (ruta `/card/:id`, ya existe en el router web 0.1), también en móvil |
| 6 | Enlace a archivada (solo web) | `card:<id>` de una tarjeta archivada | Se abre igual, marcada como archivada |
| 7 | Id inexistente (solo web) | `card:<id>` que no coincide con ninguna tarjeta del proyecto | Se queda como texto normal, sin chip |
| 8 | Acciones humanas en el detalle (solo web) | Abrir una tarjeta desde un enlace | El detalle enseña `mark_done_btn` («Mark done» en Verified, ver `pipeline.md` estado 8), `archive_btn` («Archive», con motivo en blocked/backlog) y `steer_field` («Message the worker»); son gestos del humano, el agente nunca los pulsa por su cuenta |

## Textos (enlaces, solo web)
| en | es |
|---|---|
| Open card | Abrir tarjeta |
| Archived | Archivada |

## Fuera de alcance
El resto de elementos del chat (compositor, transcripción y paneles laterales), cubiertos por sus propios mapas.
