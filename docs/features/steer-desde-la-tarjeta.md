# Feature: steer desde la tarjeta

## Propósito
Desde el detalle de una tarjeta en curso, escribirle al worker que la lleva sin abrir su chat: un campo «Message the worker» que hace `session.send` (modo `steer`) a la sesión owner de la tarjeta. Usa el protocolo existente; ningún mensaje nuevo.

## Archivos
- `app/ui/.../board/BoardModel.kt` — `steerTarget(card, sessions)`: regla de visibilidad (lógica pura, sin Compose).
- `app/ui/.../board/CardDetail.kt` — `SteerWorkerCard(cardId, …)`: sección «Message the worker» (campo + envío). El borrador lleva `key(cardId)`: al abrir otra tarjeta el campo amanece vacío.
- `app/ui/.../board/BoardRoute.kt` — pasa las sesiones y el `onSteer` (`sessions.send(ownerId, text, Steer)`).
- `gpui/src/state/board_helpers.rs` — `steer_target(card, sessions)` y `should_clear_steer(...)`: misma regla y cuándo el ack vacía el campo (misma tarjeta y texto intacto, bordes recortados).
- `gpui/src/ui/board/inputs.rs` — input `steer` (placeholder «Message the worker», como el mapa).
- `gpui/src/ui/board/detail.rs` + `detail_actions.rs` — sección «Message the worker» (botón `Send`, deshabilitado sin texto y mientras vuela).
- `gpui/src/ui/board/view_detail.rs` — `on_steer_worker` (`session.send` en modo `steer`, ignora el doble envío con `steer_sending`); `view_actions.rs` — `on_select_card` vacía el borrador solo al cambiar de tarjeta.
- Tests: `app/desktopApp/.../SteerWorkerTest.kt` (borrador por tarjeta, envío+ack, error, botón), `app/ui/.../FeedbackLoopTest.kt` (regla), `gpui/src/ui/board/view_test.rs` (payload, vaciado, error, vacío, borrador) y `board_test.rs` (regla + `should_clear_steer`).

## Datos de prueba
- Tarjeta en `InProgress` con `ownerSessionId = "s1"`, sesión `s1` viva (`Running`).
- Misma tarjeta con `s1` en `Stopped`, sin owner, y tarjeta en `Done`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Campo visible | Abrir el detalle de una tarjeta en curso con owner y sesión viva | `steer_field` con placeholder «Message the worker», `steer_send_btn` («Send», deshabilitado sin texto) |
| 2 | Oculto sin owner | Detalle de tarjeta en curso sin `ownerSessionId` | No hay `steer_field` |
| 3 | Oculto con sesión parada | Owner en `Stopped` o `Error` | No hay `steer_field` |
| 4 | Oculto fuera de curso | Tarjeta en `Done` (o cualquier estado ≠ `InProgress`) aunque tenga owner vivo | No hay `steer_field` |
| 5 | Enviado | Escribir y pulsar Send en estado 1 | `session.send` con `{sessionId: owner, text, mode: "steer"}`; Send se desactiva mientras vuela (doble clic = un envio); aviso «Sent to …»; el campo se vacía con el ack **solo si sigues en esa tarjeta y no escribiste nada más**; el texto llega al chat del worker |
| 6 | Error | Enviar cuando el hub rechaza el `session.send` | Aviso de error con el motivo; el texto no se pierde (el campo conserva lo escrito) |
| 7 | Borrador por tarjeta | Escribir en la tarjeta A y abrir la B | El campo de B amanece vacío; el ack de A nunca vacía lo de B; reabrir la misma tarjeta conserva lo escrito |

## Fuera de alcance
- Abrir el chat del worker (eso ya lo hace la tira del pipeline y `arena_chat_*`).
- Adjuntos en el mensaje: solo texto.
- Modo `queue`: siempre `steer` (si la sesión está libre, el hub abre el turno).
