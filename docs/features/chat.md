# Feature: Cabecera del chat

## Propósito
Mostrar la persona, la sesión activa y su estado en la cabecera del chat, y permitir detener una sesión viva.

## Archivos
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/ChatHeader.kt` — cabecera del chat en Compose
- `app/ui/src/commonMain/kotlin/dev/potion/ui/app/SessionWorkspace.kt` — cableado de acciones de sesión
- `gpui/src/ui/chat/header.rs` — cabecera del chat en GPUI
- tests: `app/desktopApp/src/test/kotlin/dev/potion/desktop/StopActionsTest.kt`

## Datos de prueba
- Una sesión en estado vivo (`Running`, `Idle`, etc.) y otra en estado `Stopped`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Detener sesión | Abrir una sesión viva (`isLive`) | Botón `stop_session` (descripción «Stop session») en la cabecera; al pulsarlo envía `session.stop` con el id de la sesión. En sesiones `Stopped` o `Error`, `stop_session` no existe |

## Fuera de alcance
El resto de elementos del chat (compositor, transcripción y paneles laterales), cubiertos por sus propios mapas.
