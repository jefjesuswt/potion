# Feature: steer desde la tarjeta

## Propósito
Desde el detalle de una tarjeta en curso, escribirle al worker que la lleva sin abrir su chat: un campo «Message the worker» que hace `session.send` (modo `steer`) a la sesión owner de la tarjeta. Usa el protocolo existente; ningún mensaje nuevo.

## Archivos
- `app/ui/.../board/BoardModel.kt` — `steerTarget(card, sessions)`: regla de visibilidad (lógica pura).
- `app/ui/.../board/CardDetail.kt` — sección «Message the worker» (campo + envío).
- `app/ui/.../board/BoardRoute.kt` — pasa las sesiones y el `onSteer` (`sessions.send(ownerId, text, Steer)`).
- `gpui/src/state/board_helpers.rs` — `steer_target(card, sessions)`: misma regla (lógica pura).
- `gpui/src/ui/board/inputs.rs` — input `steer`.
- `gpui/src/ui/board/detail.rs` + `detail_actions.rs` — sección «Message the worker».
- `gpui/src/ui/board/view_detail.rs` — `on_steer_worker` (`session.send` en modo `steer`).
- Tests: `app/ui/.../UiLogicTest.kt` (o `FeedbackLoopTest.kt`), `gpui/src/ui/board/board_test.rs`.

## Datos de prueba
- Tarjeta en `InProgress` con `ownerSessionId = "s1"`, sesión `s1` viva (`Running`).
- Misma tarjeta con `s1` en `Stopped`, sin owner, y tarjeta en `Done`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Campo visible | Abrir el detalle de una tarjeta en curso con owner y sesión viva | `steer_field` con placeholder «Message the worker», `steer_send_btn` («Send»); el botón solo se activa con texto |
| 2 | Oculto sin owner | Detalle de tarjeta en curso sin `ownerSessionId` | No hay `steer_field` |
| 3 | Oculto con sesión parada | Owner en `Stopped` o `Error` | No hay `steer_field` |
| 4 | Oculto fuera de curso | Tarjeta en `Done` (o cualquier estado ≠ `InProgress`) aunque tenga owner vivo | No hay `steer_field` |
| 5 | Enviado | Escribir y pulsar Send en estado 1 | `session.send` con `{sessionId: owner, text, mode: "steer"}`; aviso «Sent to …»; el campo se vacía; el texto llega al chat del worker |
| 6 | Error | Enviar cuando el hub rechaza el `session.send` | Aviso de error con el motivo; el texto no se pierde (el campo conserva lo escrito) |

## Fuera de alcance
- Abrir el chat del worker (eso ya lo hace la tira del pipeline y `arena_chat_*`).
- Adjuntos en el mensaje: solo texto.
- Modo `queue`: siempre `steer` (si la sesión está libre, el hub abre el turno).
